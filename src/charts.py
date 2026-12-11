"""One shared look for every chart, so the UI feels consistent.

Backgrounds are transparent, and the web page sets the text and grid colors,
so the same chart works in light and dark mode.
"""
import json

import plotly.graph_objects as go
import plotly.io as pio

ACCENT = "#6E56CF"     # main color (violet)
ACCENT_LIGHT = "#B9A8F0"
BEFORE = "#E5484D"     # raw data / problems
AFTER = "#12A594"      # clean data / fixed
NEUTRAL = "#8B8D98"
CLASS_COLORS = {"<=50K": ACCENT_LIGHT, ">50K": ACCENT}
MODEL_COLORS = {"Logistic Regression": "#3E63DD", "Random Forest": "#12A594"}
COLORWAY = [ACCENT, AFTER, "#F76B15", BEFORE, "#3E63DD", "#D6409F", NEUTRAL]
DIVERGING = [[0, BEFORE], [0.5, "rgba(128,128,128,0.08)"], [1, ACCENT]]


def style(fig: go.Figure, title: str, height: int = 380) -> go.Figure:
    fig.update_layout(
        title={"text": title, "x": 0, "xanchor": "left", "font": {"size": 15}},
        height=height,
        margin={"l": 56, "r": 20, "t": 56, "b": 48},
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(0,0,0,0)",
        colorway=COLORWAY,
        font={"family": "Inter, -apple-system, Segoe UI, system-ui, sans-serif", "size": 12},
        legend={"orientation": "h", "y": -0.18, "x": 0},
        bargap=0.3,
        hoverlabel={"font": {"family": "Inter, system-ui, sans-serif"}},
    )
    fig.update_xaxes(zeroline=False, automargin=True)
    fig.update_yaxes(zeroline=False, automargin=True)
    fig.update_traces(selector={"type": "bar"}, marker_line_width=0)
    return fig


def to_json(fig: go.Figure) -> dict:
    """Plotly figure -> plain dict the browser can draw with Plotly.js."""
    return json.loads(pio.to_json(fig, validate=False))
