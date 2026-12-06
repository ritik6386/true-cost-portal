import json
import logging
from typing import AsyncGenerator, Awaitable, Callable
from fastapi import APIRouter, UploadFile, File, HTTPException, status
from fastapi.responses import StreamingResponse
from app.schemas.analysis import AuditResponse, TextAuditRequest
from app.services.audit_service import AuditService

logger = logging.getLogger(__name__)
router = APIRouter()
audit_service = AuditService()

SSE_HEADERS = {
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}


def _sse_response(stream: AsyncGenerator[dict, None]) -> StreamingResponse:
    """Wraps an async event generator in a Server-Sent Events StreamingResponse."""
    async def event_generator():
        try:
            async for event in stream:
                yield f"data: {json.dumps(event)}\n\n"
        except Exception as e:
            logger.exception(f"Streaming error: {e}")
            yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers=SSE_HEADERS,
    )


async def _run_audit_request(action: Callable[[], Awaitable[AuditResponse]]) -> AuditResponse:
    """Executes an audit coroutine with uniform HTTP error mapping."""
    try:
        return await action()
    except HTTPException:
        raise
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(ve))
    except Exception as e:
        logger.exception(f"Unhandled analysis error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Forensic document analysis failed: {str(e)}",
        )


async def _read_validated_pdf(file: UploadFile) -> bytes:
    """Validates an uploaded PDF file and returns its in-memory bytes."""
    filename = file.filename or ""
    if not (filename.lower().endswith(".pdf") or file.content_type == "application/pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid file format. Please upload a valid PDF document.",
        )

    pdf_bytes = await file.read()
    if len(pdf_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded PDF file is empty.",
        )
    return pdf_bytes


@router.post("/analyze", response_model=AuditResponse, status_code=status.HTTP_200_OK, tags=["Forensic Audit"])
async def analyze_loan_document(file: UploadFile = File(...)):
    """
    Receives an uploaded loan agreement (PDF), performs in-memory text extraction,
    runs forensic clause auditing via Google Gemini, and computes
    exact deterministic amortization schedules.
    """
    pdf_bytes = await _read_validated_pdf(file)
    return await _run_audit_request(lambda: audit_service.process_pdf(pdf_bytes))


@router.post("/analyze/stream", tags=["Forensic Audit"])
async def analyze_loan_document_stream(file: UploadFile = File(...)):
    """
    Server-Sent Events (SSE) streaming endpoint for raw PDF fallback workflows.
    """
    pdf_bytes = await _read_validated_pdf(file)
    return _sse_response(audit_service.process_pdf_stream(pdf_bytes))


@router.post("/analyze/text", response_model=AuditResponse, status_code=status.HTTP_200_OK, tags=["Forensic Audit"])
async def analyze_redacted_text(payload: TextAuditRequest):
    """
    Receives locally extracted and PII-redacted contract text JSON payload,
    ensuring raw personal data never leaves the client device.
    """
    return await _run_audit_request(lambda: audit_service.process_text(payload.text))


@router.post("/analyze/text/stream", tags=["Forensic Audit"])
async def analyze_redacted_text_stream(payload: TextAuditRequest):
    """
    SSE streaming endpoint for locally PII-redacted loan contract text.
    """
    if len(payload.text.strip()) < 10:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Extracted contract text is empty or too short for forensic analysis.",
        )
    return _sse_response(audit_service.process_text_stream(payload.text))
