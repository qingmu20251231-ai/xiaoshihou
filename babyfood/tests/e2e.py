"""宝宝辅食助手桌面与手机浏览器回归。"""
import datetime
import sys
from playwright.sync_api import sync_playwright
from test_server import isolated_server, report_directory, sample_birth

OUTPUT = report_directory("e2e")
FAILS = []
PASSED = []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + ((" | " + detail) if detail else ""))
    if ok:
        PASSED.append(name)
    else:
        FAILS.append(name + (" | " + detail if detail else ""))

with isolated_server() as BASE, sync_playwright() as p:
    browser = p.chromium.launch(headless=True, channel="chrome")
    errors = []
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    page.on("dialog", lambda d: d.accept())
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    def set_profile(birth):
        response = ctx.request.post(BASE + "/api/reset", data={"state": {"baby": {"name": "验收宝宝", "birth": birth}}})
        assert response.ok, "无法初始化隔离测试档案"
        page.goto(BASE, wait_until="networkidle")

    today = datetime.date.today()
    for label, birth in [("missing", ""), ("under-six", (today - datetime.timedelta(days=65)).isoformat()),
                         ("over-twenty-four", (today - datetime.timedelta(days=810)).isoformat())]:
        set_profile(birth)
        check("home.age-gate." + label, page.locator(".dish2,.checks input").count() == 0)
    set_profile(sample_birth())

    # 首页
    check("home.page-heading", page.get_by_role("heading", level=1).is_visible())
    check("home.dishes>=2", page.locator(".dish2").count() >= 2)
    check("home.reasons", page.locator(".why").count() >= 2)
    check("home.reason-srcs", page.locator(".why .fbs").count() >= 1)
    check("home.checks", page.locator(".checks input").count() == 5)
    check("home.no-obs-card", "排敏怎么观察" not in page.locator("#view").inner_text())

    # 验证持久化取消，不仅看当前页面的本地状态。
    lunch = page.locator('.checks input[data-check="lunch_eaten"]')
    lunch.check()
    page.wait_for_function("fetch('/api/state').then(r=>r.json()).then(j => j.state.meals.some(m => m.auto && m.meal === 'lunch'))")
    check("home.daily-summary-count", "".join(page.locator(".stat-pair strong").first.inner_text().split()) == "1笔")
    check("home.daily-summary-meal", "午餐" in page.locator(".journal-latest").inner_text())
    lunch.uncheck()
    page.reload(wait_until="networkidle")
    page.locator('[data-tab="diary"]').click()
    check("diary.unchecked-stays-removed", page.locator(".entry").count() == 0)
    page.locator('[data-tab="home"]').click()
    lunch.check()
    page.wait_for_timeout(700)
    page.locator('[data-tab="diary"]').click()
    page.wait_for_timeout(300)
    check("diary.auto-entry", page.locator(".entry").count() >= 1)
    check("diary.auto-tag", "打卡" in page.locator(".entry").first.inner_text())
    page.locator('[data-action="del-meal"]').first.click()
    page.wait_for_timeout(600)
    check("diary.deleted", page.locator(".entry").count() == 0)

    # 记一笔
    page.locator("#foodChips button").first.click()
    page.locator('[data-r="ok"]').click()
    page.locator('[data-action="save-meal"]').click()
    page.wait_for_timeout(600)
    check("diary.manual-entry", page.locator(".entry").count() == 1)
    page.locator('[data-action="del-meal"]').first.click()
    page.wait_for_timeout(600)

    # 查一查
    page.locator('[data-tab="kb"]').click()
    page.wait_for_timeout(300)
    check("kb.map-groups", page.locator(".mapcell").count() >= 20)
    food = page.locator(".mapcell").first
    food.focus()
    page.keyboard.press("Enter")
    check("kb.keyboard-food-detail", page.get_by_role("dialog").is_visible())
    page.keyboard.press("Escape")
    check("kb.escape-restores-focus", not page.get_by_role("dialog").is_visible() and food.evaluate("el => el === document.activeElement"))
    page.fill("#kbq", "验收找不到的食材")
    clear_search = page.locator('[data-action="clear-map-search"]')
    check("kb.empty-search-recovery", page.locator(".mapcell").count() == 0 and clear_search.is_visible())
    clear_search.click()
    check("kb.clear-restores-foods", page.locator(".mapcell").count() >= 20)
    check("kb.no-forbidden-on-map", "严格禁用清单" not in page.locator("#view").inner_text())
    page.locator('[data-kbsub="risk"]').click()
    page.wait_for_timeout(300)
    risk = page.locator("#view").inner_text()
    check("kb.risk-forbidden", "严格禁用清单" in risk)
    check("kb.risk-honey", "蜂蜜" in risk)
    check("kb.risk-obs", "排敏怎么观察" in risk)
    page.locator('[data-kbsub="season"]').click()
    page.wait_for_timeout(300)
    check("kb.season-region", "成都" in page.locator("#view").inner_text())

    # 问一问（离线四段）
    page.locator('[data-tab="ask"]').click()
    page.locator("#askInput").fill("10个月能吃虾吗")
    page.locator('[data-action="ask-send"]').click()
    page.wait_for_timeout(1500)
    bub = page.locator(".bub.ai").last.inner_text()
    check("ask.four-sections", all(k in bub for k in ["【结论】", "【怎么做】", "【依据】", "【红旗与就医】"]))

    # 我的
    page.locator('[data-tab="me"]').click()
    page.wait_for_timeout(300)
    me = page.locator("#view").inner_text()
    check("me.config-card", "AI 模型配置" in me)
    check("me.require-switch", page.locator("#aiRequire").count() == 1)
    check("me.clear-key-btn", page.locator('[data-action="clear-ai-key"]').count() == 1)
    check("me.disclaimer", "不构成医疗建议" in me)

    # ---- v2.0 检查 ----
    page.locator('[data-tab="home"]').click(); page.wait_for_timeout(300)
    home_txt = page.locator("#view").inner_text()
    check("v2.home.no-rules-card", "喂养红线" not in home_txt)
    check("v2.home.no-basis-card", "依据与声明" not in home_txt)
    check("v2.menu.gate-lines", page.locator(".gate").count() == 2)
    dedupe = page.evaluate("(()=>{const dupg=buildMenu(7).some(m=>{const g=m.dishes.flatMap(d=>d.items).map(f=>groupOf(f));return new Set(g).size!==g.length});const dupi=buildMenu(7).some(m=>{const i=m.dishes.flatMap(d=>d.items).map(f=>f.id);return new Set(i).size!==i.length});return !dupg&&!dupi})()")
    check("v2.menu.no-dup-in-meal", dedupe)
    seeds = page.evaluate("(()=>{let bad=0;for(let s=1;s<40;s++){buildMenu(s).forEach(m=>{const g=m.dishes.flatMap(d=>d.items).map(f=>groupOf(f));if(new Set(g).size!==g.length)bad++;if(m.gates.cats<3)bad++;if(m.gates.newProt>1)bad++;if(m.dishes.some(d=>d.type==='finger'&&d.items.some(f=>f.ck)))bad++;})}return bad})()")
    check("v2.menu.dedupe-40-seeds", seeds == 0, str(seeds))
    limited_menu = page.evaluate("""() => {
        const {blacklist, meals} = STATE;
        try {
            STATE.meals = [{foods: KB.foods.map(f => f.id), reaction: 'ok', date: todayStr()}];
            STATE.blacklist = KB.foods.filter(f => f.cat === 'grain' && !['wheat','oat'].includes(f.id)).map(f => f.id);
            return buildMenu(1).flatMap(meal => meal.dishes.flatMap(dish => dish.items.map(groupOf)));
        } finally { STATE.blacklist = blacklist; STATE.meals = meals; }
    }""")
    check("menu.family-unique-across-meals", "gluten" in limited_menu and len(set(limited_menu)) == len(limited_menu), str(limited_menu))
    check("v2.iron.egg-not-rich", page.evaluate("ironRich(KB.foods.find(f=>f.id==='egg_yolk'))===false && ironRich(KB.foods.find(f=>f.id==='pork_liver'))===true"))
    page.locator('[data-tab="diary"]').click(); page.wait_for_timeout(400)
    centered = page.evaluate("(()=>{const s=document.querySelector('.datestrip');const b=s.querySelector('button.on');if(!s||!b)return 'no-el';const inner=b.getBoundingClientRect().left-s.getBoundingClientRect().left+s.scrollLeft;const c=Math.abs((inner+b.clientWidth/2)-(s.scrollLeft+s.clientWidth/2));return 'cw='+s.clientWidth+' sw='+s.scrollWidth+' sl='+s.scrollLeft+' diff='+Math.round(c)})()")
    check("v2.diary.today-centered", centered.startswith("cw=") and int(centered.split("diff=")[1]) < 80, centered)
    yesterday = (today - datetime.timedelta(days=1)).isoformat()
    page.locator(f'[data-action="pickdate"][data-date="{yesterday}"]').click()
    page.locator('[data-tab="home"]').click()
    page.locator("#recordShortcut").click()
    selected = page.locator('[data-action="pickdate"].on')
    check("home.log-shortcut-selects-today", selected.get_attribute("data-date") == today.isoformat())
    page.locator('[data-tab="kb"]').click(); page.wait_for_timeout(300)
    page.locator('[data-kbsub="map"]').click(); page.wait_for_timeout(300)
    page.locator('[data-action="add-custom"]').click(); page.wait_for_timeout(200)
    page.fill("#cfName", "测试藜麦")
    page.select_option("#cfCat", "谷薯类")
    page.locator('[data-action="save-custom"]').click(); page.wait_for_timeout(500)
    map_txt = page.locator("#view").inner_text()
    check("v2.custom.added", ("测试藜麦" in map_txt) and ("自定义·未验真" in map_txt))
    page.locator('.mapcell:has-text("测试藜麦")').click(); page.wait_for_timeout(300)
    page.locator('[data-action="del-custom"]').click(); page.wait_for_timeout(500)
    check("v2.custom.deleted", "测试藜麦" not in page.locator("#view").inner_text())
    # 日记里搜图谱外食物 → 一键创建并选中 → 能保存
    page.locator('[data-tab="diary"]').click(); page.wait_for_timeout(300)
    page.fill("#foodSearch", "图谱外测试菜"); page.wait_for_timeout(300)
    check("v2.diary.quick-create-chip", page.locator('[data-action="quick-custom"]').count() == 1)
    chip_bg = page.evaluate("getComputedStyle(document.querySelector('[data-action=\"quick-custom\"]')).backgroundColor")
    check("v2.diary.quick-create-visible", chip_bg not in ("rgba(0, 0, 0, 0)", "transparent"), chip_bg)
    # 不点绿色按钮、直接保存 → 应自动弹出新建窗（名称预填），不再只报「先选至少一种食材」
    page.locator('[data-action="save-meal"]').click(); page.wait_for_timeout(300)
    check("v2.diary.save-opens-create-modal", page.locator("#cfName").count() == 1 and page.input_value("#cfName") == "图谱外测试菜")
    page.locator("#modalX").click(); page.wait_for_timeout(200)
    page.locator('[data-action="quick-custom"]').click(); page.wait_for_timeout(300)
    page.select_option("#cfCat", "油脂/调味品(不计入七类)")
    page.locator('[data-action="save-custom"]').click(); page.wait_for_timeout(600)
    page.locator('[data-action="save-meal"]').click(); page.wait_for_timeout(700)
    check("v2.diary.quick-create-saves", "图谱外测试菜" in page.locator("#view").inner_text())
    page.locator('[data-action="del-meal"]').first.click(); page.wait_for_timeout(600)
    page.locator('[data-tab="kb"]').click(); page.wait_for_timeout(200); page.locator('[data-kbsub="map"]').click(); page.wait_for_timeout(300)
    page.locator('.mapcell:has-text("图谱外测试菜")').click(); page.wait_for_timeout(300)
    page.locator('[data-action="del-custom"]').click(); page.wait_for_timeout(500)
    stream = page.evaluate("fetch('/api/ai/stream',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'hi'})}).then(r=>r.headers.get('content-type'))")
    check("v2.stream.offline-json", "json" in stream)
    # 问答记录持久化：提问瞬间落盘，流式中途刷新也不丢问题
    page.locator('[data-tab="ask"]').click(); page.wait_for_timeout(200)
    page.fill("#askInput", "持久化测试问题")
    page.locator('[data-action="ask-send"]').click(); page.wait_for_timeout(150)
    page.reload(wait_until="networkidle")
    page.locator('[data-tab="ask"]').click(); page.wait_for_timeout(400)
    ask_txt = page.locator("#chat").inner_text()
    check("v2.chat.question-survives-fast-reload", "持久化测试问题" in ask_txt)
    page.fill("#askInput", "完整回答测试")
    page.locator('[data-action="ask-send"]').click()
    page.wait_for_function("fetch('/api/state').then(r=>r.json()).then(j=>{const c=(j.state.chat||[]);return c.length>0&&c[c.length-1].mode!=='pending'})", timeout=90000)
    page.reload(wait_until="networkidle")
    page.locator('[data-tab="ask"]').click(); page.wait_for_timeout(400)
    ask_txt2 = page.locator("#chat").inner_text()
    check("v2.chat.persist-after-reload", "完整回答测试" in ask_txt2 and "【结论】" in ask_txt2)
    # 只清理测试问答，保留用户真实记录（不用清空按钮，避免误删生产数据）
    page.evaluate("""(async()=>{const s=await (await fetch('/api/state')).json();const ids=(s.state.chat||[]).filter(c=>['持久化测试问题','完整回答测试'].includes(c.q)).map(c=>c.id);if(ids.length)await fetch('/api/remove',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat:ids})});})()""")
    page.wait_for_timeout(600)
    page.reload(wait_until="networkidle"); page.locator('[data-tab="ask"]').click(); page.wait_for_timeout(400)
    check("v2.chat.cleared", "完整回答测试" not in page.locator("#chat").inner_text())

    # 移动端 390
    m = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    mp = m.new_page()
    merr = []
    mp.on("pageerror", lambda e: merr.append(str(e)))
    mp.goto(BASE, wait_until="networkidle")
    ow = mp.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth")
    check("mobile.no-h-overflow", ow)
    small = mp.evaluate("""Array.from(document.querySelectorAll('.tabbar button,.chips button,.reacts button,.datestrip button,.btn,.ck')).filter(e=>{const r=e.getBoundingClientRect();return r.height>0&&r.height<44}).length""")
    check("mobile.tap>=44", small == 0, str(small) + " undersized")
    fs = mp.evaluate("getComputedStyle(document.querySelector('#foodSearch')||document.createElement('input')).fontSize")
    mp.locator('[data-tab="diary"]').click(); mp.wait_for_timeout(300)
    fs = mp.evaluate("getComputedStyle(document.querySelector('#foodSearch')).fontSize")
    check("mobile.input16", fs == "16px", fs)
    check("mobile.no-pageerror", len(merr) == 0, ";".join(merr[:2]))
    mp.locator('[data-tab="home"]').click()
    mp.screenshot(path=OUTPUT / "mobile-home.png", full_page=False)
    m.close()

    page.locator('[data-tab="home"]').click()
    page.screenshot(path=OUTPUT / "desktop-home.png", full_page=False)
    check("console.no-errors", len(errors) == 0, ";".join(errors[:3]))
    # 旧缓存自愈：内嵌构建号与服务器不一致时，强制带唯一参数跳转（模拟微信 webview 攥着旧页面）
    page.evaluate("window.__BUILD__=1; sessionStorage.clear(); document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_timeout(1500)
    check("v2.stale.force-renav", "?r=" in page.url, page.url)
    ctx.close()
    browser.close()

print("\n==== E2E SUMMARY: %d PASS / %d FAIL ====" % (len(PASSED), len(FAILS)))
for f in FAILS: print(" -", f)
sys.exit(1 if FAILS else 0)
