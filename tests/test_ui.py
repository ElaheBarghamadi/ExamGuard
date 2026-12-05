from django.contrib.staticfiles import finders
from django.test import Client


def test_ui_index_is_served_at_root():
    response = Client().get("/")

    assert response.status_code == 200
    html = response.content.decode()
    assert 'lang="fa"' in html
    assert 'dir="rtl"' in html
    assert "آزمون‌گارد" in html
    assert "ui/js/app.js" in html
    assert "ambient-bg" in html
    assert "ui/css/app.css" in html


def test_ui_static_assets_are_discoverable():
    assert finders.find("ui/css/tokens.css")
    assert finders.find("ui/css/app.css")
    assert finders.find("ui/js/app.js")
    assert finders.find("ui/fonts/Vazirmatn-Variable.woff2")
