#!/usr/bin/env python3
"""Generate a downloadable PDF security report from a scan-results JSON file.

Usage:
    python scripts/security-report/generate.py \
        [scripts/security-report/data/scan-latest.json] \
        [/mnt/documents/security-report.pdf]

The JSON input has the shape:
    {
      "scanned_at": ISO-8601 string,
      "scanners": { "<name>": "success" | "failed", ... },
      "fixed":     [ {id, title, severity, detail}, ... ],
      "remaining": [ {id, title, severity, status, detail}, ... ],
      "new":       [ {id, title, severity, detail}, ... ]
    }
"""

import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

# --- brand tokens (mirrors src/index.css) ------------------------------------
BRAND = colors.HexColor("#0FA9D6")   # --primary cyan
INK = colors.HexColor("#141A21")     # --foreground
MUTED = colors.HexColor("#5A6672")
RULE = colors.HexColor("#DBE3EA")
BAND = colors.HexColor("#F2F6F9")

SEVERITY_COLORS = {
    "critical": colors.HexColor("#B3261E"),
    "high": colors.HexColor("#D2453B"),
    "medium": colors.HexColor("#C9821B"),
    "low": colors.HexColor("#4A7FB5"),
    "warn": colors.HexColor("#C9821B"),
    "info": colors.HexColor("#5A6672"),
}

CONTENT_WIDTH = 6.5 * inch


def _register_font() -> str:
    """Register DejaVu Sans so non-ASCII characters render correctly."""
    try:
        regular = subprocess.check_output(
            ["fc-match", "-f", "%{file}", "DejaVu Sans"], text=True
        ).strip()
        bold = subprocess.check_output(
            ["fc-match", "-f", "%{file}", "DejaVu Sans:bold"], text=True
        ).strip()
        pdfmetrics.registerFont(TTFont("Body", regular))
        pdfmetrics.registerFont(TTFont("Body-Bold", bold))
        pdfmetrics.registerFontFamily("Body", normal="Body", bold="Body-Bold")
        return "Body"
    except Exception:
        return "Helvetica"


FONT = _register_font()
FONT_BOLD = "Body-Bold" if FONT == "Body" else "Helvetica-Bold"


def _styles():
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "title", parent=base["Title"], fontName=FONT_BOLD, fontSize=22,
            leading=27, textColor=INK, alignment=TA_LEFT, spaceAfter=2,
        ),
        "subtitle": ParagraphStyle(
            "subtitle", parent=base["Normal"], fontName=FONT, fontSize=10,
            leading=14, textColor=MUTED,
        ),
        "h2": ParagraphStyle(
            "h2", parent=base["Heading2"], fontName=FONT_BOLD, fontSize=13.5,
            leading=17, textColor=INK, spaceBefore=18, spaceAfter=6,
        ),
        "body": ParagraphStyle(
            "body", parent=base["Normal"], fontName=FONT, fontSize=9.5,
            leading=13.5, textColor=INK,
        ),
        "muted": ParagraphStyle(
            "muted", parent=base["Normal"], fontName=FONT, fontSize=9,
            leading=13, textColor=MUTED,
        ),
        "cell": ParagraphStyle(
            "cell", parent=base["Normal"], fontName=FONT, fontSize=9,
            leading=12.5, textColor=INK,
        ),
        "cellhead": ParagraphStyle(
            "cellhead", parent=base["Normal"], fontName=FONT_BOLD, fontSize=9,
            leading=12.5, textColor=colors.white,
        ),
        "id": ParagraphStyle(
            "id", parent=base["Normal"], fontName=FONT, fontSize=8,
            leading=11, textColor=MUTED,
        ),
    }


S = _styles()


def _fmt_date(value: str) -> str:
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return value
    return dt.astimezone(timezone.utc).strftime("%d %b %Y, %H:%M UTC")


def _sev_chip(severity: str) -> Paragraph:
    sev = (severity or "info").lower()
    color = SEVERITY_COLORS.get(sev, MUTED)
    return Paragraph(
        f'<font color="#{color.hexval()[2:]}"><b>{sev.upper()}</b></font>', S["cell"]
    )


def _summary_cards(data) -> Table:
    counts = [
        ("Fixed", len(data.get("fixed", [])), colors.HexColor("#2E8B57")),
        ("Remaining", len(data.get("remaining", [])), colors.HexColor("#C9821B")),
        ("Newly introduced", len(data.get("new", [])),
         colors.HexColor("#B3261E") if data.get("new") else colors.HexColor("#2E8B57")),
    ]
    big = ParagraphStyle("big", fontName=FONT_BOLD, fontSize=26, leading=32,
                         alignment=1)
    lab = ParagraphStyle("lab", fontName=FONT, fontSize=9.5, leading=13,
                         alignment=1, textColor=MUTED)
    row = [
        Table(
            [[Paragraph(f'<font color="#{color.hexval()[2:]}">{count}</font>', big)],
             [Paragraph(label, lab)]],
            colWidths=[CONTENT_WIDTH / 3 - 8],
            style=TableStyle([
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
            ]),
        )
        for label, count, color in counts
    ]

    return Table(
        [row],
        colWidths=[CONTENT_WIDTH / 3] * 3,
        style=TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), BAND),
            ("BOX", (0, 0), (-1, -1), 0.75, RULE),
            ("INNERGRID", (0, 0), (-1, -1), 0.75, RULE),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 12),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
        ]),
    )


def _findings_table(items, show_status: bool) -> Table:
    header = ["Severity", "Finding", "Detail"]
    if show_status:
        header.insert(2, "Status")
    widths = [0.85 * inch, 1.9 * inch, 3.75 * inch]
    if show_status:
        widths = [0.8 * inch, 1.7 * inch, 0.9 * inch, 3.1 * inch]

    rows = [[Paragraph(h, S["cellhead"]) for h in header]]
    for item in items:
        row = [
            _sev_chip(item.get("severity", "info")),
            Paragraph(
                f'<b>{item.get("title", "")}</b><br/>'
                f'<font size="7.5" color="#{MUTED.hexval()[2:]}">{item.get("id", "")}</font>',
                S["cell"],
            ),
            Paragraph(item.get("detail", ""), S["cell"]),
        ]
        if show_status:
            row.insert(2, Paragraph(item.get("status", "Open"), S["cell"]))
        rows.append(row)

    table = Table(rows, colWidths=widths, repeatRows=1)
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), BRAND),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("GRID", (0, 0), (-1, -1), 0.5, RULE),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]
    for i in range(1, len(rows)):
        if i % 2 == 0:
            style.append(("BACKGROUND", (0, i), (-1, i), BAND))
    table.setStyle(TableStyle(style))
    return table


def _section(title: str, items, show_status=False, empty_note="No items."):
    flow = [Paragraph(title, S["h2"])]
    if items:
        flow.append(_findings_table(items, show_status))
    else:
        flow.append(Paragraph(empty_note, S["muted"]))
    return flow


SCANNER_LABELS = {
    "supabase": "Backend database & auth linter",
    "supabase_lov": "Lovable backend policy scanner",
    "app_mcp": "Application code scanner",
    "connector_security_scan": "Connector credential scanner",
    "dependencies": "Dependency vulnerability scanner",
}


def _scanner_table(scanners: dict) -> Table:

    rows = [[Paragraph("Scanner", S["cellhead"]), Paragraph("Result", S["cellhead"])]]
    for name, status in scanners.items():
        ok = str(status).lower() == "success"
        color = colors.HexColor("#2E8B57") if ok else colors.HexColor("#B3261E")
        rows.append([
            Paragraph(SCANNER_LABELS.get(name, name.replace("_", " ").title()), S["cell"]),
            Paragraph(
                f'<font color="#{color.hexval()[2:]}"><b>'
                f'{"Completed" if ok else "Failed"}</b></font>',
                S["cell"],
            ),
        ])
    table = Table(rows, colWidths=[3.9 * inch, 2.6 * inch], repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), BRAND),
        ("GRID", (0, 0), (-1, -1), 0.5, RULE),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    return table


def _footer(canvas, doc):
    canvas.saveState()
    canvas.setFont(FONT, 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(1 * inch, 0.6 * inch, "EdgeIQ — Security Report (confidential)")
    canvas.drawRightString(7.5 * inch, 0.6 * inch, f"Page {canvas.getPageNumber()}")
    canvas.setStrokeColor(RULE)
    canvas.setLineWidth(0.5)
    canvas.line(1 * inch, 0.78 * inch, 7.5 * inch, 0.78 * inch)
    canvas.restoreState()


def build(data: dict, output: Path) -> Path:
    output.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(
        str(output),
        pagesize=letter,
        leftMargin=inch, rightMargin=inch,
        topMargin=0.9 * inch, bottomMargin=inch,
        title="EdgeIQ Security Report",
        author="EdgeIQ",
    )

    new_items = data.get("new", [])
    verdict = (
        "No newly introduced issues. All remaining items are reviewed and accepted."
        if not new_items
        else f"{len(new_items)} newly introduced issue(s) require attention."
    )

    flow = [
        Paragraph("Security Scan Report", S["title"]),
        Paragraph(f"EdgeIQ · Scan completed {_fmt_date(data.get('scanned_at', ''))}", S["subtitle"]),
        Spacer(1, 8),
        HRFlowable(width="100%", thickness=2, color=BRAND, spaceAfter=14),
        _summary_cards(data),
        Spacer(1, 10),
        Paragraph(f"<b>Verdict:</b> {verdict}", S["body"]),
    ]

    flow += _section("Fixed in this cycle", data.get("fixed", []),
                     empty_note="No findings were fixed in this cycle.")
    flow += _section("Remaining findings", data.get("remaining", []), show_status=True,
                     empty_note="No remaining findings.")
    flow += _section("Newly introduced findings", new_items,
                     empty_note="None — no regressions were detected in this scan.")

    flow += [
        Paragraph("Scanner coverage", S["h2"]),
        _scanner_table(data.get("scanners", {})),
        Spacer(1, 10),
        Paragraph(
            "Automated scanning covers common misconfigurations (RLS, grants, storage "
            "policies, auth settings and dependency CVEs). It is not a substitute for "
            "manual review or penetration testing.",
            S["muted"],
        ),
    ]


    doc.build(flow, onFirstPage=_footer, onLaterPages=_footer)
    return output


def main():
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(
        "scripts/security-report/data/scan-latest.json")
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(
        "/mnt/documents/security-report.pdf")
    data = json.loads(src.read_text())
    print(f"Wrote {build(data, out)}")


if __name__ == "__main__":
    main()
