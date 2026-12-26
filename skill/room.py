"""Study-room workbook reader and renderer for SparkACEHarness's structured executor."""
from __future__ import annotations

import datetime as dt
import hashlib
import html
import json
import posixpath
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
DAYS = "CDEFG"
HOURS = range(9, 17)
MAX_XML = 6_000_000
NAMES = {"walk": "可直接去", "book": "须预约", "closed": "不开放", "check": "待确认"}
KEYS = {
    "desk": {
        "A": "closed",
        "B": "walk",
        "C": "check",
        "D": "book"
    },
    "rights": {
        "可用": "walk",
        "需约": "book",
        "不可用": "closed",
        "未知": "check"
    }
}

def read_part(zf, name):
    if zf.getinfo(name).file_size > MAX_XML:
        raise ValueError("Oversized workbook part")
    raw = zf.read(name)
    if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper() or b"\0" in raw:
        raise ValueError("Expected plain UTF-8 workbook XML")
    return ET.fromstring(raw)


def read_fills(styles):
    fills = []
    for fill in styles.findall("./{*}fills/{*}fill"):
        pat = fill.find("./{*}patternFill")
        kind = pat.get("patternType", "none") if pat is not None else "unsupported"
        c = fill.find("./{*}patternFill/{*}fgColor")
        raw = c.get("rgb", "") if c is not None else ""
        if kind == "none":
            fills.append(None)
        elif kind == "solid" and c is not None and "tint" not in c.attrib:
            fills.append("#" + raw[-6:].upper() if re.fullmatch(r"(?:[0-9a-fA-F]{2})?[0-9a-fA-F]{6}", raw) else "?")
        else:
            fills.append("?")
    fmt = []
    for xf in styles.findall("./{*}cellXfs/{*}xf"):
        idx = int(xf.get("fillId", "0"))
        if not 0 <= idx < len(fills):
            raise ValueError("Missing fill style")
        fmt.append(fills[idx] if xf.get("applyFill") not in ("0", "false") else None)
    return fmt


def text_value(node, strings):
    if node is None:
        return ""
    if node.find("./{*}f") is not None or node.get("t") == "e":
        raise ValueError("Formula or error at " + node.get("r", "?"))
    kind = node.get("t", "n")
    raw = node.findtext("./{*}v", "") or ""
    if kind == "s":
        index = int(raw)
        if not 0 <= index < len(strings):
            raise ValueError("Bad shared string")
        raw = strings[index]
    if kind == "inlineStr":
        raw = "".join(t.text or "" for t in node.findall(".//{*}t"))
    return raw.strip()


def read_room(sheet, name, idx, strings, styles):
    # No approximation of Excel's rendering rules. A format we don't understand must not grant access.
    for tag in ("conditionalFormatting", "mergeCell", "tablePart", "drawing"):
        if sheet.find(".//{*}" + tag) is not None:
            raise ValueError(f"{name}: unsupported {tag}. Use the static template.")
    for tag in ("row", "col"):
        if any(item.get("hidden") in ("1", "true") or "style" in item.attrib or
               item.get("customFormat") in ("1", "true") for item in sheet.iterfind(".//{*}" + tag)):
            raise ValueError(f"{name}: hidden or inherited {tag} formatting is not supported")
    cells = {}
    for c in sheet.findall("./{*}sheetData/{*}row/{*}c"):
        ref = c.get("r")
        if not ref or ref in cells:
            raise ValueError("Missing or duplicate coordinate")
        cells[ref] = c

    def value(address):
        return text_value(cells.get(address), strings)

    def paint(address):
        if address not in cells:
            return None
        i = int(cells[address].get("s", "0"))
        if not 0 <= i < len(styles):
            raise ValueError("Missing cell style")
        return styles[i]

    if value("B3") != name:
        raise ValueError(f"{name}: room in B3 must match sheet name")
    # A pasted sixth day or ninth time row must not silently disappear.
    for address in ("H5", "B14"):
        if value(address):
            raise ValueError(
                f"{name}!{address}: extra grid header. "
                "Use only Monday to Friday, 09:00–17:00, and keep H5 and B14 blank."
            )
    dates = []
    for col in DAYS:
        serial = value(col+"5")
        if not re.fullmatch(r"\d{1,5}(?:\.0+)?", serial):
            raise ValueError("Expected Excel dates in C5:G5")
        dates.append(dt.date(1899, 12, 30) + dt.timedelta(days=int(float(serial))))
    if dates[0].weekday() or dates[0].year < 2000 or any(
            date != dates[0] + dt.timedelta(days=i) for i, date in enumerate(dates)):
        raise ValueError("Expected consecutive Monday to Friday headers")
    slots = []
    for hour in HOURS:
        row = hour - 3
        if value("B"+str(row)).replace("-", "–") != f"{hour:02d}:00–{hour+1:02d}:00":
            raise ValueError(f"{name}: unexpected time in B{row}")
        for day, col in enumerate(DAYS):
            address = col + str(row)
            if value(address):
                raise ValueError(f"{name}!{address}: unexpected text in a fill-only slot")
            slots.append(dict(cell=address, day=day, hour=hour, fill=paint(address)))
    legend = []
    for row in range(16, 24):
        swatch, note = f"B{row}", f"C{row}"
        text, color = value(note), paint(swatch)
        if not text and color is None:
            continue
        if len(text) > 240 or "\n" in text or "\r" in text or not text or color in (None, "?"):
            raise ValueError(f"{name}!{swatch}: need a static solid RGB sample and a short legend sentence")
        legend.append(dict(id=f"S{idx+1}:{note}", swatch=swatch, cell=note, fill=color, text=text))
    if not legend:
        raise ValueError("A sheet has no legend")
    for addr in cells:
        if re.fullmatch(r"[BC]\d+", addr) and int(addr[1:]) >= 24 and (value(addr) or paint(addr)):
            raise ValueError(f"{name}: extra rows below the supported legend")
    return dict(name=name, demo=value("C3") == "虚构样表", dates=[d.isoformat() for d in dates], legend=legend, slots=slots)


def inspect_book(book):
    if book.stat().st_size > 8_000_000:
        raise ValueError("Use a workbook under 8 MB")
    with zipfile.ZipFile(book) as z:
        names = z.namelist()
        if (len(names) > 120 or len(names) != len(set(names))
                or sum(info.file_size for info in z.infolist()) > 20_000_000
                or any(n.lower().endswith(".bin") or "externallinks/" in n.lower() for n in names)):
            raise ValueError("Use a small .xlsx without macros or external links")
        wb = read_part(z, "xl/workbook.xml")
        meta = wb.find("./{*}workbookPr")
        if meta is not None and meta.get("date1904") in ("1", "true"):
            raise ValueError("1904 date convention is not supported")
        styles = read_fills(read_part(z, "xl/styles.xml"))
        rels = {r.get("Id"): r.get("Target") for r in read_part(z, "xl/_rels/workbook.xml.rels")
                if r.get("Type", "").endswith("/worksheet") and r.get("TargetMode") != "External"}
        strings = []
        if "xl/sharedStrings.xml" in names:
            strings = ["".join(t.text or "" for t in si.findall(".//{*}t"))
                       for si in read_part(z, "xl/sharedStrings.xml").findall("./{*}si")]
        sheets = wb.findall("./{*}sheets/{*}sheet")
        if not 1 <= len(sheets) <= 8:
            raise ValueError("Expected one to eight rooms")
        rooms = []
        for idx, s in enumerate(sheets):
            dest = posixpath.normpath(posixpath.join("/xl", rels[s.get(REL)])).lstrip("/")
            if not re.fullmatch(r"xl/worksheets/[^/]+\.xml", dest) or s.get("state", "visible") != "visible":
                raise ValueError("Expected visible worksheets")
            rooms.append(read_room(read_part(z, dest), s.get("name"), idx, strings, styles))
        if len({r["name"] for r in rooms}) != len(rooms) or any(r["dates"] != rooms[0]["dates"] for r in rooms):
            raise ValueError("Room names must be distinct and dates must match")
    return dict(version=1, sha256=hashlib.sha256(book.read_bytes()).hexdigest(),
                week=rooms[0]["dates"][0], slots=len(rooms)*40, rooms=rooms)


def extract(book, source):
    return inspect_book(book)


REASONS = {
    "agreed": "两次判断一致", "unclear": "原文未给出确定安排", "disagree": "模型两次判断有分歧",
    "invalid": "模型输出不完整", "missing": "原格没有填色", "unsupported": "不支持这种填色",
    "unknown": "本表图例没有这种填色", "conflict": "同色对应多条不同说明"
}


def decision(readings):
    invalid = ("check", "invalid")
    if not isinstance(readings, list) or len(readings) != len(KEYS):
        return invalid
    answers = []
    for (prompt, code), answer in zip(KEYS.items(), readings):
        if (not isinstance(answer, dict) or answer.get("prompt") != prompt or
                answer.get("stop") != "stop" or not isinstance(answer.get("raw"), str)):
            return invalid
        result = code.get(answer["raw"].strip())
        if not result:
            return invalid
        answers.append(result)
    if len(set(answers)) != 1:
        return "check", "disagree"
    return answers[0], "unclear" if answers[0] == "check" else "agreed"


def resolve(slot, legend):
    color = slot["fill"]
    matching = [e for e in legend if e["fill"] == color]
    action, refs = "check", [e["id"] for e in matching]
    if color is None:
        why = "missing"
    elif color == "?":
        why = "unsupported"
    elif not matching:
        why = "unknown"
    elif len({e["text"] for e in matching}) != 1:
        why = "conflict"
    else:
        action, why = matching[0]["action"], matching[0]["reason"]
    return dict(**slot, refs=refs, action=action, reason=why)


def assemble(source, trace):
    if trace.get("sourceHash") != source["sha256"]:
        raise ValueError("Trace belongs to a different workbook")
    expected = [(entry["id"], entry["text"]) for r in source["rooms"] for entry in r["legend"]]
    predictions = trace["predictions"]
    if expected != [(p["id"], p["text"]) for p in predictions]:
        raise ValueError("Trace must cover every legend in source order")
    rows = {p["id"]: p for p in predictions}
    review, rooms, cache = 0, [], {}
    for room in source["rooms"]:
        legend = []
        for entry in room["legend"]:
            p = rows[entry["id"]]
            readings = p.get("readings")
            action, why = decision(readings)
            if (action, why) != (p.get("action"), p.get("reason")):
                raise ValueError("Label does not follow from readings")
            if cache.setdefault(entry["text"], readings) != readings:
                raise ValueError("Identical notices must reuse their readings")
            legend.append(dict(**entry, readings=readings, action=action, reason=why))
        slots = [resolve(s, legend) for s in room["slots"]]
        review += sum(s["action"] == "check" for s in slots)
        rooms.append(dict(name=room["name"], dates=room["dates"], legend=legend, slots=slots))
    return dict(version=1, demo=any(r["demo"] for r in source["rooms"]), sha256=source["sha256"], week=source["week"], slots=source["slots"],
                rooms=rooms, review=review, prompts=KEYS, info=trace["info"])


def escaped(value):
    return re.sub(r"([\\\[\]{}_*!|~" + chr(96) + r"])", r"\\\1", html.escape(value, quote=False))


def schedule(data):
    lines = ["# 自习室时段表 / Room for Study", "",
             ("虚构样表。 " if data["demo"] else "") + "请以现场公告为准。不提供实时余座或预约服务。",
             "", f"周一 {data['week']} · 共 {data['slots']} 个时段 · {data['review']} 个待确认",
             "", "来源工作簿 SHA-256 " + data["sha256"], ""]
    for idx, room in enumerate(data["rooms"], 1):
        lines.extend([f"## {escaped(room['name'])}", ""])
        for day, date in enumerate(room["dates"]):
            lines.extend([f"### {date} 周{'一二三四五'[day]}", ""])
            for slot in room["slots"]:
                if slot["day"] != day:
                    continue
                hr, ref = slot["hour"], slot["cell"]
                refs = "、".join(s.split(":")[1] for s in slot["refs"]) or "无"
                lines.append(f"- {hr:02d}:00–{hr+1:02d}:00 · {NAMES[slot['action']]} · "
                             f"S{idx}!{ref} · 本表图例 {refs} · {REASONS[slot['reason']]}")
            lines.append("")
        lines.extend(["### 本表说明原文", ""])
        for entry in room["legend"]:
            lines.append(f"- {entry['swatch']} → {entry['cell']} · {escaped(entry['text'])} "
                         f"（模型建议 {NAMES[entry['action']]}，{REASONS[entry['reason']]}）")
        lines.extend(["", "若同色说明冲突，时段表统一标为待确认。请向值班员核实。", ""])
    return "\n".join(lines)


def deliver(book, source, trace, page, data, guide, view):
    source_data = json.loads(source.read_text(encoding="utf-8"))
    if inspect_book(book) != source_data:
        raise ValueError("Source inventory is stale or modified")
    result = assemble(source_data, json.loads(trace.read_text(encoding="utf-8")))
    template = page.read_text(encoding="utf-8")
    if template.count("@@BOARD@@") != 1:
        raise ValueError("Expected one board container")
    embedded = json.dumps(result, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    files = [(data, json.dumps(result, ensure_ascii=False, indent=2)+"\n"),
             (guide, schedule(result)), (view, template.replace("@@BOARD@@", embedded))]
    for target, text in files:
        with Path(target).open("x", encoding="utf-8", newline="\n") as stream:
            stream.write(text)
    return dict(slots=result["slots"], review=result["review"], rooms=len(result["rooms"]))
