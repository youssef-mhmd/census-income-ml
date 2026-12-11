"""One shared look for every chart, so the UI feels consistent.

The charts are quiet: a muted grid, neutral bars, and one ink color (ACCENT)
on the thing that matters in each chart. Red is only used for problems.
Backgrounds are transparent and the web page sets the text and grid colors,
so the same chart works in light and dark mode.
"""
import json

import plotly.graph_objects as go
import plotly.io as pio

ACCENT = "#1A9583"      # ink teal: the one thing that matters in a chart
ACCENT_SOFT = "rgba(26, 149, 131, 0.35)"
NEUTRAL = "#8E8E96"     # the other series
NEUTRAL_SOFT = "rgba(142, 142, 150, 0.4)"
PROBLEM = "#D9534F"     # missing values, raw-data problems, negative weights
BEFORE = NEUTRAL        # raw data
AFTER = ACCENT          # clean data
CLASS_COLORS = {"<=50K": NEUTRAL_SOFT, ">50K": ACCENT}
MODEL_COLORS = {"Logistic Regression": NEUTRAL, "Random Forest": ACCENT}
COLORWAY = [ACCENT, NEUTRAL, PROBLEM]
DIVERGING = [[0, PROBLEM], [0.5, "rgba(128,128,128,0.06)"], [1, ACCENT]]

SANS = "IBM Plex Sans, -apple-system, Segoe UI, system-ui, sans-serif"
MONO = "IBM Plex Mono, ui-monospace, Menlo, Consolas, monospace"


def style(fig: go.Figure, title: str, height: int = 360) -> go.Figure:
    fig.update_layout(
        title={"text": title, "x": 0, "xanchor": "left", "font": {"size": 14, "family": SANS}},
        height=height,
        margin={"l": 56, "r": 16, "t": 52, "b": 48},
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(0,0,0,0)",
        colorway=COLORWAY,
        font={"family": SANS, "size": 12},
        legend={"orientation": "h", "y": -0.18, "x": 0, "font": {"size": 12}},
        bargap=0.32,
        hoverlabel={"font": {"family": SANS}},
    )
    fig.update_xaxes(zeroline=False, automargin=True, tickfont={"family": MONO, "size": 11})
    fig.update_yaxes(zeroline=False, automargin=True, tickfont={"family": MONO, "size": 11})
    fig.update_traces(selector={"type": "bar"}, marker_line_width=0)
    return fig


def to_json(fig: go.Figure) -> dict:
    """Plotly figure -> plain dict the browser can draw with Plotly.js."""
    return json.loads(pio.to_json(fig, validate=False))
