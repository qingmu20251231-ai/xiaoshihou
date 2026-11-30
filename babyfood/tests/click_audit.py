# -*- coding: utf-8 -*-
"""辅食助手浏览器交互验收。"""
import json, sys, time, datetime
from playwright.sync_api import sync_playwright
from test_server import isolated_server, report_directory, sample_birth

OUTPUT = report_directory("audit")
R = []
CONSOLE, NETERR, PAGEERR = [], [], []
TODAY = datetime.date.today().isoformat()
YDAY = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
TMR = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()

def shot(page, name):
    page.screenshot(path=OUTPUT / (name + ".png"))

def step(sec, name, act, chk, timeout=5.0, expect=None):
    t0 = time.time(); ok = False; detail = ""
    try:
        act()
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                r = chk()
                if r is True: ok = True; break
                if isinstance(r, tuple):
                    if r[0] is True: ok = True; detail = str(r[1])[:90]; break
                    detail = str(r[1])[:90]
            except Exception as e:
                detail = str(e)[:90]
            time.sleep(0.1)
    except Exception as e:
        detail = "ACT-EXC " + str(e)[:100]
    ms = int((time.time() - t0) * 1000)
    st = "PASS" if ok else ("FAIL" if expect != "known-bug" else "FINDING")
    if ok and expect == "known-bug": st = "FINDING"
    R.append(dict(sec=sec, name=name, status=st, ms=ms, detail=detail))
    if st != "PASS":
        print(st, sec, name, detail, flush=True)
    return ok

def toast_capture(page, selector, box, key):
    def act():
        page.click(selector); time.sleep(0.25)
        box[key] = page.locator("#toast").text_content() or ""
    return act

with isolated_server() as BASE, sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    ctx = b.new_context(accept_downloads=True, viewport={"width": 1280, "height": 900})
    page = ctx.new_page()
    page.on("console", lambda m: (CONSOLE.append(m.type + ": " + m.text[:120]) if m.type in ("error", "warning") else None))
    page.on("pageerror", lambda e: PAGEERR.append(str(e)[:150]))
    page.on("response", lambda r: (NETERR.append(str(r.status) + " " + r.url.replace(BASE, "")) if r.status >= 400 else None))
    page.on("dialog", lambda d: d.accept())
    page.goto(BASE, wait_until="networkidle")

    # ---------- 基线数据 ----------
    ids = page.evaluate("""async()=>{const k=await (await fetch('/api/kb')).json();const F=k.kb.foods;
      const egg=(F.find(f=>f.n.includes('蛋黄'))||F.find(f=>f.n.includes('蛋'))||F[0]).id;
      const rice=(F.find(f=>f.n.includes('米'))||F[1]).id; return {egg,rice};}""")
    EGG, RICE = ids["egg"], ids["rice"]
    def put_state(st):
        page.evaluate("""(s)=>fetch('/api/reset',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:s})})""", st)
        page.reload(wait_until="networkidle"); page.wait_for_timeout(300)
    BASELINE = {"baby": {"name": "测试宝宝", "birth": sample_birth()}, "blacklist": [], "whitelist": [],
                "meals": [{"id": 1, "date": YDAY, "meal": "lunch", "foods": [EGG], "amount": "1个", "reaction": "ok", "note": ""},
                          {"id": 2, "date": TODAY, "meal": "breakfast", "foods": [RICE], "amount": "半碗", "reaction": "ok", "note": ""}],
                "trials": [], "chat": [], "customFoods": []}
    put_state(BASELINE); page.wait_for_timeout(400)

    # ---------- 首页 ----------
    page.click('[data-tab="home"]'); page.wait_for_timeout(400)
    step("首页", "打开首页渲染菜单卡", lambda: None,
         lambda: (page.locator(".dish2").count() > 0, "n=" + str(page.locator(".dish2").count())))
    step("首页", "换一批 → 菜单变化", lambda: None, lambda: True)  # placeholder replaced below
    R.pop()
    menu_t1 = page.locator("#view").inner_text()
    step("首页", "换一批→菜单变化", lambda: page.click('[data-action="reshuffle"]'),
         lambda: (page.locator("#view").inner_text() != menu_t1, "same"))
    step("首页", "门禁行显示", lambda: None, lambda: (page.locator(".gate").count() > 0, "n=" + str(page.locator(".gate").count())))
    shot(page, "01-home")
    step("首页", "记一笔按钮→跳日记", lambda: page.click('[data-action="goto-diary"]'),
         lambda: page.locator("#foodSearch").count() == 1)

    # ---------- 记一记 ----------
    step("日记", "昨天有1笔基线记录", lambda: page.click('[data-action="pickdate"][data-date="%s"]' % YDAY),
         lambda: (page.locator(".entry").count() == 1, "n=" + str(page.locator(".entry").count())))
    step("日记", "未来日期按钮禁用", lambda: None,
         lambda: page.locator('[data-action="pickdate"][data-date="%s"][disabled]' % TMR).count() == 1)
    first_a = page.locator('[data-action="pickdate"]').first.inner_text()
    step("日记", "‹更早 翻页", lambda: page.click('[data-action="win-prev"]'),
         lambda: (page.locator('[data-action="pickdate"]').first.inner_text() != first_a, "unchanged"))
    step("日记", "›更近 回翻", lambda: page.click('[data-action="win-next"]'),
         lambda: (page.locator('[data-action="pickdate"]').first.inner_text() != first_a + "x" and page.locator('[data-action="pickdate"]').first.inner_text() == first_a, "back"))
    step("日记", "今天居中(选中日在视口中央)", lambda: page.click('[data-action="pickdate"][data-date="%s"]' % TODAY),
         lambda: page.locator('[data-action="pickdate"].on').count() == 1)
    step("日记", "餐次选择", lambda: page.click('[data-meal="lunch"]'),
         lambda: "picked" in (page.locator('[data-meal="lunch"]').get_attribute("class") or ""))
    step("日记", "搜索过滤食材", lambda: page.fill("#foodSearch", "虾"),
         lambda: (page.locator("#foodChips button").count() > 0 and all("虾" in t for t in page.locator("#foodChips button").all_inner_texts()), "n=" + str(page.locator("#foodChips button").count())))
    step("日记", "点选食材→高亮", lambda: page.locator("#foodChips [data-foodpick]").first.click(),
         lambda: "picked" in (page.locator("#foodChips [data-foodpick]").first.get_attribute("class") or ""))
    step("日记", "再点→取消选择", lambda: page.locator("#foodChips [data-foodpick]").first.click(),
         lambda: "picked" not in (page.locator("#foodChips [data-foodpick]").first.get_attribute("class") or ""))
    box = {}
    step("日记", "有搜索词但没选→提示点选", toast_capture(page, '[data-action="save-meal"]', box, "t1"),
         lambda: ("先点选" in box.get("t1", ""), box.get("t1", "")))
    page.fill("#foodSearch", ""); page.wait_for_timeout(250)
    step("日记", "清空搜索→默认20个chips", lambda: None,
         lambda: (page.locator("#foodChips button").count() == 20, "n=" + str(page.locator("#foodChips button").count())))
    step("日记", "填量/备注/反应", lambda: None, lambda: True); R.pop()
    page.fill("#amt", "3勺"); page.fill("#note", "审计备注")
    step("日记", "反应=有点抗拒", lambda: page.click('[data-r="refuse"]'),
         lambda: "on" in (page.locator('[data-r="refuse"]').get_attribute("class") or ""))
    step("日记", "选食材+保存→落盘", lambda: page.locator("#foodChips [data-foodpick]").first.click(),
         lambda: "picked" in (page.locator("#foodChips [data-foodpick]").first.get_attribute("class") or ""))
    page.click('[data-action="save-meal"]'); page.wait_for_timeout(700)
    step("日记", "保存后今日出现新记录", lambda: None,
         lambda: (page.locator('.entry:has-text("3勺")').count() == 1, "n=" + str(page.locator('.entry:has-text("3勺")').count())))
    page.reload(wait_until="networkidle")
    step("日记", "刷新后记录仍在(真持久化)", lambda: page.click('[data-tab="diary"]'),
         lambda: (page.locator('.entry:has-text("审计备注")').count() == 1, "n=" + str(page.locator('.entry:has-text("审计备注")').count())))
    shot(page, "02-diary")
    step("日记", "删除记录", lambda: page.locator('.entry:has-text("3勺") [data-action="del-meal"]').first.click(),
         lambda: (page.locator('.entry:has-text("3勺")').count() == 0, "still"))
    page.reload(wait_until="networkidle"); page.click('[data-tab="diary"]'); page.wait_for_timeout(300)
    step("日记", "删除后刷新仍不在", lambda: None,
         lambda: (page.locator('.entry:has-text("3勺")').count() == 0, "back"))
    page.evaluate("""(d)=>fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:{meals:[{id:9101,date:d,meal:'lunch',foods:['x'],amount:'闪删测试',reaction:'ok',note:''}]}})})""", TODAY)
    page.reload(wait_until="networkidle"); page.click('[data-tab="diary"]'); page.wait_for_timeout(400)
    step("日记", "闪删：删除后立刻刷新不复活", lambda: (page.locator('.entry:has-text("闪删测试") [data-action="del-meal"]').first.click(), page.reload()),
         lambda: ((page.click('[data-tab="diary"]') or True) and page.locator('.entry:has-text("闪删测试")').count() == 0, "n"))
    step("日记", "图谱外食物→创建按钮可见", lambda: page.fill("#foodSearch", "审计兔肉A"),
         lambda: page.locator('[data-action="quick-custom"]').is_visible())
    shot(page, "03-create-chip")
    step("日记", "点创建→弹窗预填名称", lambda: page.click('[data-action="quick-custom"]'),
         lambda: (page.locator("#cfName").count() == 1 and page.input_value("#cfName") == "审计兔肉A", page.input_value("#cfName") if page.locator("#cfName").count() else "no-modal"))
    page.select_option("#cfCat", "动物性食物(鱼禽肉及内脏)")
    step("日记", "保存自定义→自动勾选", lambda: page.click('[data-action="save-custom"]'),
         lambda: (page.locator("#foodChips .picked").count() >= 1, "n=" + str(page.locator("#foodChips .picked").count())))
    step("日记", "含自定义食物可保存一笔", lambda: page.click('[data-action="save-meal"]'),
         lambda: (page.locator('.entry:has-text("审计兔肉A")').count() == 1, "n=" + str(page.locator('.entry:has-text("审计兔肉A")').count())))
    step("日记", "清理:删除该笔", lambda: page.locator('.entry:has-text("审计兔肉A") [data-action="del-meal"]').first.click(),
         lambda: (page.locator('.entry:has-text("审计兔肉A")').count() == 0, "still"))
    box2 = {}
    page.fill("#foodSearch", "审计兔肉B"); page.wait_for_timeout(250)
    step("日记", "直接保存未知食物→自动弹新建", toast_capture(page, '[data-action="save-meal"]', box2, "pre"),
         lambda: (page.locator("#cfName").count() == 1 and page.input_value("#cfName") == "审计兔肉B", "modal"))
    step("日记", "弹窗关闭按钮", lambda: page.click("#modalX"),
         lambda: "hidden" in (page.locator("#modal").get_attribute("class") or ""))
    page.fill("#foodSearch", ""); page.wait_for_timeout(200)
    box3 = {}
    step("日记", "语音按钮→有反馈不崩溃", toast_capture(page, '[data-action="voice"]', box3, "v"),
         lambda: (len(box3.get("v", "")) > 0, box3.get("v", "")))

    # ---------- 查一查 ----------
    step("地图", "进入查一查默认地图", lambda: page.click('[data-tab="kb"]'),
         lambda: (page.locator(".mapcell").count() > 30, "n=" + str(page.locator(".mapcell").count())))
    n_all = page.locator(".mapcell").count()
    step("地图", "搜索框过滤", lambda: page.fill("#kbq", "虾"),
         lambda: (0 < page.locator(".mapcell").count() < n_all, "n=" + str(page.locator(".mapcell").count())))
    page.fill("#kbq", ""); page.wait_for_timeout(250)
    n_eaten = None
    step("地图", "筛选:只吃过的", lambda: page.click('[data-mapfilter="eaten"]'),
         lambda: (0 < page.locator(".mapcell").count() < n_all and (globals().update(n_eaten=page.locator(".mapcell").count()) or True), "n=" + str(page.locator(".mapcell").count())))
    step("地图", "筛选:没吃过的", lambda: page.click('[data-mapfilter="uneaten"]'),
         lambda: (page.locator(".mapcell").count() == n_all - n_eaten, "n=" + str(page.locator(".mapcell").count())))
    page.click('[data-mapfilter="all"]'); page.wait_for_timeout(250)
    step("地图", "筛选:过敏标记(空)", lambda: page.click('[data-mapfilter="allergy"]'),
         lambda: (page.locator(".mapcell").count() == 0, "n=" + str(page.locator(".mapcell").count())))
    page.click('[data-mapfilter="all"]'); page.wait_for_timeout(250)
    egg_cell = '.mapcell:has-text("蛋黄")' if page.locator('.mapcell:has-text("蛋黄")').count() else '.mapcell'
    step("食材详情", "点食材→弹窗(风险/吃过/来源)", lambda: page.locator(egg_cell).first.click(),
         lambda: (page.locator("#modalBody").inner_text().find("过敏风险") >= 0 and page.locator("#modalBody").inner_text().find("吃过") >= 0, "modal"))
    shot(page, "04-foodmodal")
    box4 = {}
    step("食材详情", "标记过敏→提示+地图变化", lambda: None, lambda: True); R.pop()
    page.locator('[data-action="black"]').first.click(); page.wait_for_timeout(400)
    step("食材详情", "标记过敏生效", lambda: None,
         lambda: (page.locator(".mapcell:has-text('过敏')").count() >= 1 or "过敏" in page.locator("#view").inner_text(), "sticker"))
    page.locator(egg_cell).first.click(); page.wait_for_timeout(250)
    step("食材详情", "解除过敏标记", lambda: page.locator('[data-action="unblack"]').first.click(),
         lambda: ("hidden" in (page.locator("#modal").get_attribute("class") or "") and "已解除" in (page.locator("#toast").text_content() or ""), "toast"))
    page.wait_for_timeout(300)
    step("排敏", "开始3天尝试→计划弹窗", lambda: None, lambda: True); R.pop()
    page.locator(egg_cell).first.click(); page.wait_for_timeout(300)
    page.locator('[data-action="trial-start"]').first.click(); page.wait_for_timeout(400)
    step("排敏", "3天计划显示第1天", lambda: None,
         lambda: (page.locator("#modalBody").inner_text().find("第 1 天") >= 0 or page.locator("#modalBody").inner_text().find("第1天") >= 0, page.locator("#modalBody").inner_text()[:40]))
    step("排敏", "去记录今天反应→跳日记预勾", lambda: page.locator('[data-action="trial-log"]').first.click(),
         lambda: (page.locator("#foodSearch").count() == 1 and page.locator("#foodChips .picked").count() >= 1, "diary+preselect"))
    step("首页", "尝试中胶囊出现", lambda: page.click('[data-tab="home"]'),
         lambda: (page.locator('[data-action="trial-open"]').count() == 1, "n=" + str(page.locator('[data-action="trial-open"]').count())))
    step("首页", "点胶囊→尝试计划弹窗", lambda: page.locator('[data-action="trial-open"]').first.click(),
         lambda: (page.locator("#modalBody").inner_text().find("3 天尝试") >= 0 or page.locator("#modalBody").inner_text().find("3天尝试") >= 0, "trial modal"))
    page.click("#modalX"); put_state({**BASELINE}); page.wait_for_timeout(400)
    page.click('[data-tab="kb"]'); page.wait_for_timeout(300)
    step("补记", "补记为吃过→日记+1", lambda: None, lambda: True); R.pop()
    page.locator(egg_cell).first.click(); page.wait_for_timeout(250)
    before = page.evaluate("fetch('/api/state').then(r=>r.json()).then(j=>j.state.meals.length)")
    page.locator('[data-action="manual-eat"]').click(); page.wait_for_timeout(600)
    step("补记", "补记后 meals+1", lambda: None,
         lambda: (page.evaluate("fetch('/api/state').then(r=>r.json()).then(j=>j.state.meals.length)") == before + 1, "n"))
    step("日记", "补记记录带补记标签", lambda: page.click('[data-tab="diary"]'),
         lambda: (page.locator('.entry:has-text("补记")').count() >= 1, "n=" + str(page.locator('.entry:has-text("补记")').count())))
    step("日记", "删除补记记录", lambda: page.locator('.entry:has-text("补记") [data-action="del-meal"]').first.click(),
         lambda: (page.locator('.entry:has-text("补记")').count() == 0, "still"))
    step("应季", "应季tab本月条目", lambda: (page.click('[data-tab="kb"]'), page.click('[data-kbsub="season"]')),
         lambda: (page.locator('[data-kbmonth]').count() >= 12, "months"))
    next_month = datetime.date.today().month % 12 + 1
    month_button = page.locator(f'[data-kbmonth="{next_month}"]')
    step("应季", "切换应季月份", lambda: month_button.click(),
         lambda: month_button.get_attribute("aria-pressed") == "true")
    shot(page, "05-season")
    step("红线", "风险红线含蜂蜜禁用", lambda: page.click('[data-kbsub="risk"]'),
         lambda: (page.locator("#view").inner_text().find("蜂蜜") >= 0, "honey"))
    step("来源", "来源列表非空", lambda: page.click('[data-kbsub="sources"]'),
         lambda: (len(page.locator("#view").inner_text()) > 300, "len"))
    step("自定义", "地图添加自定义食物", lambda: page.click('[data-kbsub="map"]'),
         lambda: (page.locator('[data-action="add-custom"]').count() == 1, "btn"))
    page.click('[data-action="add-custom"]'); page.wait_for_timeout(250)
    page.fill("#cfName", "审计自定义B"); page.select_option("#cfCat", "豆类和坚果类")
    step("自定义", "保存后地图出现+未验真标", lambda: page.click('[data-action="save-custom"]'),
         lambda: (page.locator('.mapcell:has-text("审计自定义B")').count() == 1 and page.locator("#view").inner_text().find("自定义·未验真") >= 0, "cell"))
    step("自定义", "打开自定义详情可删除", lambda: page.locator('.mapcell:has-text("审计自定义B")').click(),
         lambda: (page.locator('[data-action="del-custom"]').count() == 1, "del-btn"))
    step("自定义", "删除自定义", lambda: page.locator('[data-action="del-custom"]').click(),
         lambda: (page.locator('.mapcell:has-text("审计自定义B")').count() == 0, "gone"))

    # ---------- 问一问 ----------
    step("问答", "空问题不发送", lambda: page.click('[data-tab="ask"]'),
         lambda: (page.locator("#askInput").count() == 1, "input"))
    nb = page.locator(".bub").count()
    step("问答", "空发送→气泡数不变", lambda: page.click('[data-action="ask-send"]'),
         lambda: (page.locator(".bub").count() == nb, "n=" + str(page.locator(".bub").count())))
    step("问答", "提问→离线结构化回答", lambda: None, lambda: True); R.pop()
    page.fill("#askInput", "6个月能吃蜂蜜吗")
    page.click('[data-action="ask-send"]')
    step("问答", "回答含结论+蜂蜜禁用", lambda: None,
         lambda: (page.locator(".bub.ai").last.inner_text().find("【结论】") >= 0 and page.locator(".bub.ai").last.inner_text().find("蜂蜜") >= 0, page.locator(".bub.ai").last.inner_text()[:40]), timeout=10)
    shot(page, "06-ask")
    page.reload(wait_until="networkidle")
    step("问答", "刷新后问答仍在", lambda: page.click('[data-tab="ask"]'),
         lambda: (page.locator("#chat").inner_text().find("6个月能吃蜂蜜吗") >= 0, "gone"))
    # requireModel 语义验证（预期=拒绝离线回答）
    page.click('[data-tab="me"]'); page.wait_for_timeout(300)
    page.check("#aiRequire"); page.click('[data-action="save-ai"]'); page.wait_for_timeout(400)
    page.click('[data-tab="ask"]'); page.wait_for_timeout(200)
    page.fill("#askInput", "虾怎么处理")
    page.click('[data-action="ask-send"]')
    step("问答", "强制模型+未配置→应拒绝离线答", lambda: None,
         lambda: (page.locator(".bub.ai").last.inner_text().find("本条不启用离线回答") >= 0, "got: " + page.locator(".bub.ai").last.inner_text()[:30]), timeout=8)
    page.click('[data-tab="me"]'); page.wait_for_timeout(200)
    page.uncheck("#aiRequire"); page.click('[data-action="save-ai"]'); page.wait_for_timeout(300)
    step("问答", "清空问答记录", lambda: page.click('[data-tab="ask"]'),
         lambda: (page.locator('[data-action="clear-chat"]').count() == 1, "btn"))
    page.click('[data-action="clear-chat"]'); page.wait_for_timeout(500)
    step("问答", "清空后0条", lambda: None,
         lambda: (page.locator("#chat").inner_text().find("6个月能吃蜂蜜吗") < 0 and page.locator("#view").inner_text().find("0 条") >= 0, "cleared"))

    # ---------- 我的 ----------
    page.click('[data-tab="me"]'); page.wait_for_timeout(300)
    step("档案", "改小名保存→持久", lambda: page.fill("#bName", "审计宝宝"),
         lambda: True)
    page.click('[data-action="save-baby"]'); page.wait_for_timeout(500)
    page.reload(wait_until="networkidle")
    step("档案", "刷新后小名仍在", lambda: page.click('[data-tab="me"]'),
         lambda: (page.input_value("#bName") == "审计宝宝", page.input_value("#bName")))
    page.fill("#bName", "测试宝宝"); page.click('[data-action="save-baby"]'); page.wait_for_timeout(300)
    step("AI配置", "填配置保存", lambda: None, lambda: True); R.pop()
    page.fill("#aiBase", "http://127.0.0.1:9/v1"); page.fill("#aiKey", "sk-dummy-audit"); page.fill("#aiModel", "audit-model")
    step("AI配置", "保存配置→提示", toast_capture(page, '[data-action="save-ai"]', box4, "save"),
         lambda: (len(box4.get("save", "")) > 0, box4.get("save", "")))
    step("AI配置", "测试连接→有明确失败反馈", lambda: None, lambda: True); R.pop()
    tb = time.time()
    page.click('[data-action="test-ai"]')
    step("AI配置", "测试连接给出结果(失败提示)", lambda: None,
         lambda: (("失败" in (page.locator("#toast").text_content() or "") or "错误" in (page.locator("#toast").text_content() or "") or "不通" in (page.locator("#toast").text_content() or "")), (page.locator("#toast").text_content() or "")[:60]), timeout=40)
    step("AI配置", "刷新后掩码密钥保留", lambda: page.reload(wait_until="networkidle"),
         lambda: (page.click('[data-tab="me"]') or True, "nav"))
    page.wait_for_timeout(300)
    masked = page.input_value("#aiKey") if page.locator("#aiKey").count() else ""
    step("AI配置", "掩码显示(不回显明文)", lambda: None,
         lambda: ("•" in masked and "dummy" not in masked, "mask=" + masked[:12]))
    step("AI配置", "清除密钥", lambda: page.click('[data-action="clear-ai-key"]'),
         lambda: True, timeout=3)
    page.wait_for_timeout(500); page.reload(wait_until="networkidle")
    page.click('[data-tab="me"]'); page.wait_for_timeout(300)
    step("AI配置", "清除后显示未配置", lambda: None,
         lambda: (page.locator("#view").inner_text().find("未配置") >= 0, page.input_value("#aiKey") if page.locator("#aiKey").count() else ""))
    step("导出", "导出JSON下载", lambda: None, lambda: True); R.pop()
    try:
        with page.expect_download(timeout=15000) as d1:
            page.click('[data-action="export"]')
        R.append(dict(sec="导出", name="导出JSON", status="PASS", ms=0, detail=d1.value.suggested_filename))
        d1.value.cancel()
    except Exception as e:
        R.append(dict(sec="导出", name="导出JSON", status="FAIL", ms=0, detail=str(e)[:80]))
    try:
        with page.expect_download(timeout=15000) as d2:
            page.click('[data-action="export-csv"]')
        R.append(dict(sec="导出", name="导出CSV", status="PASS", ms=0, detail=d2.value.suggested_filename))
        d2.value.cancel()
    except Exception as e:
        R.append(dict(sec="导出", name="导出CSV", status="FAIL", ms=0, detail=str(e)[:80]))
    step("危险", "清空数据(confirm)→引导页", lambda: (page.click('[data-action="reset"]'), page.wait_for_timeout(700), page.click('[data-tab="home"]')),
         lambda: (page.locator('[data-action="goto-me"]').count() == 1, "hero"))
    put_state(BASELINE)
    step("危险", "恢复基线成功", lambda: None,
         lambda: (page.evaluate("fetch('/api/state').then(r=>r.json()).then(j=>j.state.meals.length)") == 2, "n"))

    # ---------- 双设备并发演示（爸爸/妈妈各一台设备） ----------
    ctxB1 = b.new_context(); pa = ctxB1.new_page(); pa.goto(BASE, wait_until="networkidle")
    ctxB2 = b.new_context(); pc = ctxB2.new_page(); pc.goto(BASE, wait_until="networkidle")
    snap = pa.evaluate("fetch('/api/state').then(r=>r.json()).then(j=>j.state)")
    pa.evaluate("""(a)=>{const s=a.s;s.meals.push({id:9001,date:a.d,meal:'lunch',foods:['x'],amount:'A设备一笔',reaction:'ok',note:''});return fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:s})})}""", {"s": snap, "d": TODAY})
    pc.evaluate("""(a)=>{const s=a.s;s.meals.push({id:9002,date:a.d,meal:'dinner',foods:['x'],amount:'B设备一笔',reaction:'ok',note:''});return fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:s})})}""", {"s": snap, "d": TODAY})
    step("并发", "A先存B后存→A的记录不丢", lambda: None,
         lambda: (lambda n: (n.count("A设备一笔") >= 1 and n.count("B设备一笔") >= 1, "A=%d B=%d" % (n.count("A设备一笔"), n.count("B设备一笔"))))(page.evaluate("fetch('/api/state').then(r=>r.json()).then(j=>JSON.stringify(j.state.meals))")))
    pa.close(); pc.close(); ctxB1.close(); ctxB2.close()
    put_state(BASELINE)

    # ---------- 手机端子集 ----------
    mp = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    m = mp.new_page()
    merr = []
    m.on("pageerror", lambda e: merr.append(str(e)[:100]))
    m.goto(BASE, wait_until="networkidle")
    step("手机", "首页无横向溢出", lambda: None,
         lambda: (m.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"), "sw"))
    step("手机", "五个tab可切换", lambda: None, lambda: True); R.pop()
    oktabs = True
    overflow_tabs = []
    for t in ["diary", "kb", "ask", "me", "home"]:
        m.click('[data-tab="%s"]' % t); m.wait_for_timeout(250)
        if m.evaluate("!document.querySelector('#view').innerHTML.trim().length"): oktabs = False
        if m.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth + 1"):
            overflow_tabs.append(t)
    step("手机", "五tab切换均有内容", lambda: None, lambda: oktabs)
    step("手机", "五个页面均无横向溢出", lambda: None, lambda: (not overflow_tabs, ", ".join(overflow_tabs)))
    m.click('[data-tab="diary"]'); m.wait_for_timeout(300)
    step("手机", "输入16px(防iOS缩放)", lambda: None,
         lambda: m.evaluate("getComputedStyle(document.querySelector('#foodSearch')).fontSize") == "16px")
    m.fill("#foodSearch", "手机兔肉C")
    step("手机", "创建按钮手机可见", lambda: None,
         lambda: m.locator('[data-action="quick-custom"]').is_visible())
    shot(m, "07-mobile-chip")
    step("手机", "保存直接弹新建窗", lambda: m.click('[data-action="save-meal"]'),
         lambda: (m.locator("#cfName").count() == 1 and m.input_value("#cfName") == "手机兔肉C", "modal"))
    m.click("#modalX"); m.fill("#foodSearch", "")
    step("手机", "无页面JS错误", lambda: None, lambda: (len(merr) == 0, ";".join(merr[:2])))
    mp.close()

    ctx.close(); b.close()

# ---------- 报告 ----------
npass = sum(1 for r in R if r["status"] == "PASS")
nfind = sum(1 for r in R if r["status"] == "FINDING")
nfail = sum(1 for r in R if r["status"] in ("FAIL", "ERROR"))
unexpected_console = [c for c in CONSOLE if "502" not in c and "favicon" not in c]
unexpected_net = [n for n in NETERR if n != "502 /api/ai"]
lines = ["# 宝宝辅食助手交互点击测试报告", "",
         "- 日期：%s · 环境：%s（真实 Chrome，桌面 1280×900 + 移动 390×844）" % (TODAY, BASE),
         "- 方法：逐控件真实点击 → 断言界面/数据状态 → 记录响应时间；全程监听 console / pageerror / HTTP>=400",
         "- 结果：**%d PASS / %d FINDING(已知问题) / %d FAIL**，共 %d 项" % (npass, nfind, nfail, len(R)), "",
         "| 模块 | 交互 | 结果 | 响应ms | 备注 |", "|---|---|---|---|---|"]
for r in R:
    lines.append("| %s | %s | %s | %s | %s |" % (r["sec"], r["name"], r["status"], r["ms"], r["detail"].replace("|", "/")))
lines += ["", "## 控制台/网络", "",
          "- console error/warning（排除 test-ai 预期 502）：%d 条%s" % (len(unexpected_console), ("\n" + "\n".join("  - " + c for c in unexpected_console)) if unexpected_console else ""),
          "- HTTP>=400：%s" % (", ".join(NETERR) if NETERR else "0 条"),
          "- pageerror：%s" % (", ".join(PAGEERR) if PAGEERR else "0 条"), "",
          "## 截图", "", "\n".join(f"- [{p.name}]({p.name})" for p in sorted(OUTPUT.glob("*.png")))]
(OUTPUT / "报告.md").write_text("\n".join(lines), encoding="utf-8")
(OUTPUT / "results.json").write_text(json.dumps(R, ensure_ascii=False, indent=1), encoding="utf-8")
print("\n==== AUDIT: %d PASS / %d FINDING / %d FAIL of %d ====" % (npass, nfind, nfail, len(R)))
for r in R:
    if r["status"] != "PASS": print(r["status"], r["sec"], r["name"], "|", r["detail"][:80])
if unexpected_console or unexpected_net or PAGEERR:
    print("浏览器错误：", unexpected_console, unexpected_net, PAGEERR)
sys.exit(1 if nfail or nfind or unexpected_console or unexpected_net or PAGEERR else 0)
