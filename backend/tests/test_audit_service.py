import asyncio
import json
import pymupdf
import pytest
from unittest.mock import AsyncMock
from app.services.audit_service import AuditService
from app.schemas.analysis import ExtractedContractTerms, AuditResponse

@pytest.fixture
def sample_pdf_bytes():
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((50, 72), "STANDARD LOAN AGREEMENT: ₹600,000 at 12% APR for 48 months.")
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes

def test_process_pdf_orchestration(sample_pdf_bytes):
    service = AuditService()

    mock_terms = ExtractedContractTerms(
        principal=600000.0,
        currency="INR",
        currencySymbol="₹",
        apr=12.0,
        termMonths=48,
        gotchas=["3% Prepayment penalty", "30-day late fee", "Arbitration in Delhi"],
        plainEnglishSummary="Borrower receives ₹6,00,000 at 12% APR for a 48-month term."
    )

    service.gemini_service.analyze_document = AsyncMock(return_value=mock_terms)

    result = asyncio.run(service.process_pdf(sample_pdf_bytes))

    assert isinstance(result, AuditResponse)
    assert result.principal == 600000.0
    assert result.currency == "INR"
    assert result.currencySymbol == "₹"
    assert result.apr == 12.0
    assert result.termMonths == 48
    assert len(result.gotchas) == 3
    assert result.totalPayback > 600000.0
    assert result.monthlyPayment > 0.0
    assert result.totalInterest > 0.0
    assert len(result.schedule) == 4  # Month 12, 24, 36, 48
    assert result.schedule[-1].Remaining == 0.0

def test_process_pdf_custom_currency(sample_pdf_bytes):
    service = AuditService()

    mock_terms = ExtractedContractTerms(
        principal=50000.0,
        currency="USD",
        currencySymbol="$",
        apr=6.5,
        termMonths=24,
        gotchas=["Early payoff fee"],
        plainEnglishSummary="Auto loan of $50,000."
    )

    service.gemini_service.analyze_document = AsyncMock(return_value=mock_terms)

    result = asyncio.run(service.process_pdf(sample_pdf_bytes))

    assert result.currency == "USD"
    assert result.currencySymbol == "$"
    assert result.principal == 50000.0


def test_process_text_uses_scrubbed_payload():
    service = AuditService()

    mock_terms = ExtractedContractTerms(
        principal=120000.0,
        currency="INR",
        currencySymbol="₹",
        apr=11.0,
        termMonths=12,
        gotchas=["3% prepayment fee"],
        plainEnglishSummary="[PERSON_1] agrees to repay ₹1,20,000 over 12 months."
    )

    service.gemini_service.analyze_document = AsyncMock(return_value=mock_terms)

    scrubbed = "Borrower [PERSON_1] ([PAN_1]) borrows ₹1,20,000 at 11% APR for 12 months."
    result = asyncio.run(service.process_text(scrubbed))

    assert result.principal == 120000.0
    service.gemini_service.analyze_document.assert_awaited_once_with(
        extracted_text=scrubbed,
        pdf_bytes=b"",
        has_text=True
    )


def test_process_text_stream_emits_events():
    service = AuditService()

    async def mock_stream(*args, **kwargs):
        yield json.dumps({
            "principal": 100000.0,
            "currency": "INR",
            "currencySymbol": "₹",
            "apr": 10.0,
            "termMonths": 12,
            "gotchas": ["Late payment charge"],
            "plainEnglishSummary": "Loan summary for [PERSON_1]."
        })

    service.gemini_service.stream_analyze_document = mock_stream

    async def collect():
        events = []
        async for ev in service.process_text_stream("Borrower [PERSON_1] loan ₹100,000 at 10% for 12 months"):
            events.append(ev)
        return events

    events = asyncio.run(collect())
    event_types = [e["type"] for e in events]
    assert "status" in event_types
    assert "token" in event_types
    assert event_types[-1] == "complete"
    assert events[-1]["data"]["principal"] == 100000.0
