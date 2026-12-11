"""One shared look for every chart, so the UI feels consistent.

Backgrounds are transparent and the font color is set by the web page, so the
same chart works in light and dark mode.
"""
import json

import plotly.graph_objects as go
import plotly.io as pio

ACCENT = "#5B5BD6"     # main color
CONTRAST = "#E5484D"   # used for problems / the ">50K" class
NEUTRAL = "#8B8D98"
COLORWAY = [ACCENT, "#12A594", "#F76B15", "#E5484D", "#8E4EC6", "#3E63DD", NEUTRAL]


def style(fig: go.Figure, title: str, height: int = 380) -> go.Figure:
    fig.update_layout(
        title={"text": title, "x": 0, "xanchor": "left", "font": {"size": 15}},
        height=height,
        margin={"l": 50, "r": 20, "t": 50, "b": 50},
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(0,0,0,0)",
        colorway=COLORWAY,
        font={"family": "Inter, system-ui, sans-serif", "size": 12},
        legend={"orientation": "h", "y": -0.2},
        bargap=0.25,
    )
    fig.update_xaxes(gridcolor="rgba(128,128,128,0.15)", zeroline=False)
    fig.update_yaxes(gridcolor="rgba(128,128,128,0.15)", zeroline=False)
    return fig


def to_json(fig: go.Figure) -> dict:
    """Plotly figure -> plain dict the browser can draw with Plotly.js."""
    return json.loads(pio.to_json(fig, validate=False))
