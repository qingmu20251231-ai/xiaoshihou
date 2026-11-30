"""Verify the diary recommendation, editable portions and saved nutrition through the UI."""
import datetime
from playwright.sync_api import sync_playwright, expect
from test_server import isolated_server, report_directory, sample_birth


output = report_directory("diary-recommendation")
with isolated_server() as base, sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, channel="chrome")
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "/#diary")
    recommend = page.locator('[data-action="recommend-meal"]')
    plate = page.locator('#selectedFoods [data-action="unpick-food"]')
    expect(recommend).to_be_visible(timeout=3000)
    recommend.click()
    expect(plate).to_have_count(1)
    assert not page.request.get(base + "/api/state").json()["state"]["meals"]
    expect(page.locator("#mealInsights")).to_contain_text("铁")
    page.locator('[data-action="undo-recommendation"]').click()
    expect(plate).to_have_count(0)

    page.locator("#foodSearch").fill("牛肉")
    page.locator('[data-foodpick="beef_lean"]').click()
    page.locator("#mealPortions summary").click()
    grams = page.locator('[data-portion="beef_lean"]')
    before = page.locator("#mealInsights").inner_text()
    grams.fill("25")
    expect(grams).to_be_focused()
    assert before != page.locator("#mealInsights").inner_text()
    measured = page.locator("#mealInsights").inner_text()
    page.locator("#note").fill("测试手动份量")
    recommend.click()
    page.locator('[data-action="undo-recommendation"]').click()
    expect(plate).to_have_attribute("data-food", "beef_lean")
    expect(grams).to_have_value("25")
    assert measured == page.locator("#mealInsights").inner_text()
    expect(page.locator("#note")).to_have_value("测试手动份量")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.locator('[data-action="save-meal"]').click()
    page.wait_for_function("""fetch('/api/state').then(r=>r.json()).then(r=>
        r.state.meals.some(m=>m.grams?.beef_lean === 25 && m.foods.length === 1))""")
    page.reload()
    page.locator("#dayEntries .record-nutrition summary").click()
    expect(page.locator("#dayEntries .record-nutrition")).to_contain_text("铁")
    expect(page.locator(".diary-day-nutrition")).to_be_visible()

    # A familiar food recorded before the selected day can inform the recommendation.
    date = datetime.date.today()
    yesterday = (date - datetime.timedelta(days=1)).isoformat()
    familiar = ["rice", "beef_lean", "carrot", "banana"]
    history = [{"id": 7, "date": yesterday, "meal": "lunch",
                "foods": familiar, "reaction": "good"}]
    profile = {"baby": {"birth": sample_birth()}, "meals": history, "blacklist": ["carrot"]}
    assert page.request.post(base + "/api/reset", data={"state": profile}).ok
    page.reload()
    recommend.click()
    chosen = plate.evaluate_all("els => els.map(el => el.dataset.food)")
    assert set(chosen).intersection(familiar) and "carrot" not in chosen
    expect(page.locator("#mealInsights")).to_contain_text("10 g")
    page.locator("#mealPortions summary").click()
    for portion in page.locator("#mealPortions [data-portion]").all():
        portion.fill("20")
    page.locator("#mealPortions summary").click()
    page.locator('[data-action="show-nutrition"]').click()
    page.locator(".meal-insight-panel").screenshot(path=output / "mobile-nutrition.png")
    page.set_viewport_size({"width": 1440, "height": 960})
    page.evaluate("window.scrollTo(0, 0)")
    page.locator(".diary-form").screenshot(path=output / "desktop-diary.png")

    # The combined amount crosses the zinc upper limit only after the second meal.
    older = (date - datetime.timedelta(days=500)).isoformat()
    entries = [{"id": idx, "date": date.isoformat(), "meal": meal, "foods": ["beef_lean"],
                "reaction": "ok", "grams": {"beef_lean": 90}}
               for idx, meal in enumerate(("breakfast", "lunch"), start=1)]
    entries.append({"id": 3, "date": date.isoformat(), "meal": "snack",
                    "foods": ["rice"], "reaction": "ok", "amount": "半碗"})
    assert page.request.post(base + "/api/reset", data={"state": {"baby": {"birth": older}, "meals": entries}}).ok
    page.reload()
    daily = page.locator(".diary-day-nutrition")
    daily.locator(":scope > summary").click()
    expect(daily.locator('[data-nutrient="zinc"]')).to_contain_text("超过")
    without_weight = page.locator('.record-nutrition[data-record="3"]')
    without_weight.locator(":scope > summary").click()
    expect(without_weight.locator("[data-nutrient]")).to_have_count(0)
    expect(without_weight).to_contain_text("未填")

    # No birthday: profile entry returns to the current diary draft.
    assert page.request.post(base + "/api/reset", data={"state": {}}).ok
    page.reload()
    page.locator('[data-action="diary-profile"]').click()
    page.locator("#bBirth").fill(sample_birth())
    page.locator('[data-action="save-baby"]').click()
    expect(recommend).to_be_visible()

    # Starting an observation from the atlas invalidates a different, unsaved suggestion.
    recommend.click()
    expect(plate).to_have_count(1)
    assert plate.get_attribute("data-food") != "carrot"
    page.locator('[data-tab="kb"]').first.click()
    page.locator("#kbq").fill("胡萝卜")
    page.locator('[data-action="food-open"][data-food="carrot"]').click()
    page.locator('[data-action="trial-start"]').click()
    page.locator("#modalX").click()
    page.locator('[data-tab="diary"]').first.click()
    expect(plate).to_have_count(0)
    expect(page.locator('[data-action="undo-recommendation"]')).to_have_count(0)
    recommend.click()
    expect(plate).to_have_attribute("data-food", "carrot")
    assert not errors, errors
    browser.close()
    print("PASS diary recommendation, manual edit, undo, history, persistence and profile return")
