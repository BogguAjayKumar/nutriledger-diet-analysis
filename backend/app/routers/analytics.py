"""Endpoints for Dashboard summary, Analytics Reports, and CSV export."""

from datetime import date, timedelta
from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session
from ..database import get_db
from ..schemas import AnalyticsReport, DashboardSummary
from ..services.analytics import build_analytics_report, export_logs_csv, get_dashboard_summary
from .targets import get_or_create_target

router = APIRouter(prefix="/api/analytics", tags=["Analytics & Reports"])


@router.get("/dashboard", response_model=DashboardSummary)
def dashboard_summary(
    log_date: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    db: Session = Depends(get_db),
):
    target_date = log_date or date.today().isoformat()
    target = get_or_create_target(db)
    return get_dashboard_summary(db, target, target_date)


@router.get("/reports", response_model=AnalyticsReport)
def analytics_report(
    start_date: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    end_date: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    db: Session = Depends(get_db),
):
    end_dt = end_date or date.today().isoformat()
    start_dt = start_date or (date.fromisoformat(end_dt) - timedelta(days=13)).isoformat()
    target = get_or_create_target(db)
    return build_analytics_report(db, target, start_dt, end_dt)


@router.get("/export.csv")
def export_csv(
    start_date: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    end_date: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    db: Session = Depends(get_db),
):
    end_dt = end_date or date.today().isoformat()
    start_dt = start_date or (date.fromisoformat(end_dt) - timedelta(days=29)).isoformat()
    csv_text = export_logs_csv(db, start_dt, end_dt)
    filename = f"diet-report-{start_dt}-to-{end_dt}.csv"
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
