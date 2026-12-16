/** Original AK - TREND SNIPER Pine Script v5 source, supplied by the author. */
export const TREND_SNIPER_CODE = String.raw`//@version=5
indicator("AK - TREND SNIPER", overlay=true, max_lines_count=500, max_labels_count=500, max_boxes_count=500)

emaBase = input.int(20, "Base EMA")
atrLen = input.int(14, "ATR Length")
atrMult = input.float(1.5, "ATR Multiplier")

ema1 = ta.ema(close, emaBase)
ema2 = ta.ema(close, emaBase + 5)
ema3 = ta.ema(close, emaBase + 10)
ema4 = ta.ema(close, emaBase + 15)
ema5 = ta.ema(close, emaBase + 20)

atr = ta.atr(atrLen)

// ---- real ADX on the chart timeframe ----
[diPlus, diMinus, adxVal] = ta.dmi(14, 14)

// ---- real multi-timeframe trend ----
tfState() =>
    f = ta.ema(close, emaBase)
    s = ta.ema(close, emaBase + 20)
    close > f and f > s ? 1 : close < f and f < s ? -1 : 0

mtf(tf) => request.security(syminfo.tickerid, tf, tfState(), lookahead=barmerge.lookahead_off)

t15 = mtf("15")
t60 = mtf("60")
t240 = mtf("240")
tD = mtf("1D")

stTxt(v) => v > 0 ? "▲ BULL" : v < 0 ? "▼ BEAR" : "FLAT"
stBg(v) => v > 0 ? #00e676 : v < 0 ? #ff1744 : color.gray
stFg(v) => v > 0 ? color.black : color.white

bulls = (t15 > 0 ? 1 : 0) + (t60 > 0 ? 1 : 0) + (t240 > 0 ? 1 : 0) + (tD > 0 ? 1 : 0)
bears = (t15 < 0 ? 1 : 0) + (t60 < 0 ? 1 : 0) + (t240 < 0 ? 1 : 0) + (tD < 0 ? 1 : 0)
alignTxt = bulls > bears ? str.tostring(bulls) + "/4 LEANING UP" : bears > bulls ? str.tostring(bears) + "/4 LEANING DOWN" : "MIXED"
alignBg = bulls > bears ? color.rgb(20, 110, 60) : bears > bulls ? color.rgb(130, 30, 45) : color.rgb(40, 45, 60)

adxTxt = str.tostring(adxVal, "#.#") + (adxVal >= 25 ? " STRONG" : adxVal >= 20 ? " TRENDING" : " BUILDING")
adxBg = adxVal >= 25 ? color.rgb(20, 120, 60) : adxVal >= 20 ? color.rgb(120, 130, 30) : color.rgb(180, 140, 20)
noteTxt = adxVal < 20 ? "chop - stay light" : bulls > bears and diPlus > diMinus ? "trending up" : bears > bulls and diMinus > diPlus ? "trending down" : "trend vs MTF conflict"

var float ep = na
var float sl = na
var float tp1 = na
var float tp2 = na
var float tp3 = na
var float tp4 = na
var bool isShort = false
var bool inTrade = false
var int entryBar = na
var bool tp1Hit = false
var bool tp2Hit = false
var bool tp3Hit = false
var bool tp4Hit = false

// signals are blocked while a position is running
sellSignal = ta.crossunder(close, ema1) and close < ema5 and not inTrade
buySignal = ta.crossover(close, ema1) and close > ema5 and not inTrade
sig = sellSignal or buySignal

plot(ema1, "EMA 1", color=color.new(#2962FF, 30))
plot(ema2, "EMA 2", color=color.new(#2962FF, 45))
plot(ema3, "EMA 3", color=color.new(#2962FF, 60))
plot(ema4, "EMA 4", color=color.new(#2962FF, 75))
plot(ema5, "EMA 5", color=color.new(#2962FF, 85))

if sig
    isShort := sellSignal
    ep := close
    sl := isShort ? high + atr * atrMult : low - atr * atrMult
    tp1 := isShort ? ep - atr : ep + atr
    tp2 := isShort ? ep - atr * 2 : ep + atr * 2
    tp3 := isShort ? ep - atr * 3 : ep + atr * 3
    tp4 := isShort ? ep - atr * 4 : ep + atr * 4
    entryBar := bar_index
    inTrade := true
    tp1Hit := false
    tp2Hit := false
    tp3Hit := false
    tp4Hit := false

// targets latch once touched instead of resetting every bar
if inTrade
    tp1Hit := tp1Hit or (isShort ? low <= tp1 : high >= tp1)
    tp2Hit := tp2Hit or (isShort ? low <= tp2 : high >= tp2)
    tp3Hit := tp3Hit or (isShort ? low <= tp3 : high >= tp3)
    tp4Hit := tp4Hit or (isShort ? low <= tp4 : high >= tp4)

slHit = inTrade and (isShort ? high >= sl : low <= sl)

wasInTrade = inTrade
if inTrade and (slHit or tp4Hit)
    inTrade := false

var box targetBox = na
var box stopBox = na
var line l_ep = na
var line l_sl = na
var line l_tp1 = na
var line l_tp2 = na
var line l_tp3 = na
var line l_tp4 = na
var label tag_sig = na
var label tag_ep = na
var label tag_sl = na
var label tag_tp1 = na
var label tag_tp2 = na
var label tag_tp3 = na
var label tag_tp4 = na

if sig
    // history keeps the position boxes plus the entry / TP / SL level lines
    // only the text labels are cleared so just the newest setup is annotated
    label.delete(tag_sig)
    label.delete(tag_ep)
    label.delete(tag_sl)
    label.delete(tag_tp1)
    label.delete(tag_tp2)
    label.delete(tag_tp3)
    label.delete(tag_tp4)

    tag_sig := label.new(bar_index, isShort ? high : low, "▲ SQ", style=isShort ? label.style_label_down : label.style_label_up, color=isShort ? color.red : #00e676, textcolor=color.white, size=size.small)

    targetBox := box.new(bar_index, tp4, bar_index + 15, ep, border_color=color.new(color.green, 40), bgcolor=color.new(color.green, 92))
    stopBox := box.new(bar_index, ep, bar_index + 15, sl, border_color=color.new(color.red, 40), bgcolor=color.new(color.red, 92))

    l_ep := line.new(bar_index, ep, bar_index + 15, ep, color=color.orange, width=2)
    l_sl := line.new(bar_index, sl, bar_index + 15, sl, color=#ff1744, width=1, style=line.style_solid)
    l_tp1 := line.new(bar_index, tp1, bar_index + 15, tp1, color=#00e676, width=1, style=line.style_dashed)
    l_tp2 := line.new(bar_index, tp2, bar_index + 15, tp2, color=#00e676, width=1, style=line.style_dashed)
    l_tp3 := line.new(bar_index, tp3, bar_index + 15, tp3, color=#00e676, width=1, style=line.style_dashed)
    l_tp4 := line.new(bar_index, tp4, bar_index + 15, tp4, color=#00e676, width=1, style=line.style_solid)

    tag_ep := label.new(bar_index + 5, ep, "ENTRY  " + str.tostring(ep, "#.##"), style=label.style_label_left, color=color.orange, textcolor=color.black, size=size.small)
    tag_sl := label.new(bar_index + 5, sl, "STOP  " + str.tostring(sl, "#.##"), style=label.style_label_left, color=#ff1744, textcolor=color.white, size=size.small)

    tag_tp1 := label.new(bar_index + 5, tp1, "TP1  " + str.tostring(tp1, "#.##"), style=label.style_label_left, color=#00e676, textcolor=color.black, size=size.small)
    tag_tp2 := label.new(bar_index + 5, tp2, "TP2  " + str.tostring(tp2, "#.##"), style=label.style_label_left, color=#00e676, textcolor=color.black, size=size.small)
    tag_tp3 := label.new(bar_index + 5, tp3, "TP3  " + str.tostring(tp3, "#.##"), style=label.style_label_left, color=#00e676, textcolor=color.black, size=size.small)
    tag_tp4 := label.new(bar_index + 5, tp4, "TP4  " + str.tostring(tp4, "#.##"), style=label.style_label_left, color=#00e676, textcolor=color.black, size=size.small)

// only the running setup keeps extending; finished boxes and lines freeze as history
if wasInTrade and not sig
    if not na(l_ep)
        line.set_x2(l_ep, bar_index + 5)
        line.set_x2(l_sl, bar_index + 5)
        line.set_x2(l_tp1, bar_index + 5)
        line.set_x2(l_tp2, bar_index + 5)
        line.set_x2(l_tp3, bar_index + 5)
        line.set_x2(l_tp4, bar_index + 5)

    if not na(targetBox)
        box.set_right(targetBox, bar_index + 5)

    if not na(stopBox)
        box.set_right(stopBox, bar_index + 5)

    if not na(tag_ep)
        label.set_x(tag_ep, bar_index + 5)

    if not na(tag_sl)
        label.set_x(tag_sl, bar_index + 5)

    if not na(tag_tp1)
        label.set_x(tag_tp1, bar_index + 5)
        label.set_text(tag_tp1, (tp1Hit ? "✔ " : "") + "TP1  " + str.tostring(tp1, "#.##"))

    if not na(tag_tp2)
        label.set_x(tag_tp2, bar_index + 5)
        label.set_text(tag_tp2, (tp2Hit ? "✔ " : "") + "TP2  " + str.tostring(tp2, "#.##"))

    if not na(tag_tp3)
        label.set_x(tag_tp3, bar_index + 5)
        label.set_text(tag_tp3, (tp3Hit ? "✔ " : "") + "TP3  " + str.tostring(tp3, "#.##"))

    if not na(tag_tp4)
        label.set_x(tag_tp4, bar_index + 5)
        label.set_text(tag_tp4, (tp4Hit ? "✔ " : "") + "TP4  " + str.tostring(tp4, "#.##"))

riskAmt = not na(ep) and not na(sl) ? math.abs(ep - sl) : na
barsHeld = inTrade and not na(entryBar) ? bar_index - entryBar : na
openPL = inTrade and not na(riskAmt) and riskAmt > 0 ? (isShort ? (ep - close) / riskAmt : (close - ep) / riskAmt) : na

targetsReached = (tp1Hit ? 1 : 0) + (tp2Hit ? 1 : 0) + (tp3Hit ? 1 : 0) + (tp4Hit ? 1 : 0)

stateText = na(ep) ? "WAITING" : not inTrade ? (tp4Hit ? "TP4 DONE" : "STOPPED") : isShort ? "▼ SHORT" : "▲ LONG"
stateColor = na(ep) or not inTrade ? color.gray : isShort ? color.purple : #00b0ff

var table topTable = table.new(position.top_right, 2, 7, bgcolor=color.rgb(18, 22, 30), border_color=color.rgb(35, 40, 50), border_width=1)
var table botTable = table.new(position.bottom_right, 3, 7, bgcolor=color.rgb(18, 22, 30), border_color=color.rgb(35, 40, 50), border_width=1)

if barstate.islast
    table.cell(topTable, 0, 0, "15M", text_color=color.gray, text_size=size.small)
    table.cell(topTable, 1, 0, stTxt(t15), bgcolor=stBg(t15), text_color=stFg(t15), text_size=size.small)

    table.cell(topTable, 0, 1, "1H", text_color=color.gray, text_size=size.small)
    table.cell(topTable, 1, 1, stTxt(t60), bgcolor=stBg(t60), text_color=stFg(t60), text_size=size.small)

    table.cell(topTable, 0, 2, "4H", text_color=color.gray, text_size=size.small)
    table.cell(topTable, 1, 2, stTxt(t240), bgcolor=stBg(t240), text_color=stFg(t240), text_size=size.small)

    table.cell(topTable, 0, 3, "1D", text_color=color.gray, text_size=size.small)
    table.cell(topTable, 1, 3, stTxt(tD), bgcolor=stBg(tD), text_color=stFg(tD), text_size=size.small)

    table.cell(topTable, 0, 4, "ALIGN", text_color=color.gray, text_size=size.small)
    table.cell(topTable, 1, 4, alignTxt, bgcolor=alignBg, text_color=color.white, text_size=size.small)

    table.cell(topTable, 0, 5, "ADX", text_color=color.gray, text_size=size.small)
    table.cell(topTable, 1, 5, adxTxt, bgcolor=adxBg, text_color=color.white, text_size=size.small)

    table.cell(topTable, 0, 6, "NOTE", text_color=color.gray, text_size=size.small)
    table.cell(topTable, 1, 6, noteTxt, bgcolor=color.rgb(30, 35, 45), text_color=color.gray, text_size=size.small)

    table.cell(botTable, 0, 0, "◆ AK", bgcolor=color.rgb(25, 30, 40), text_color=color.teal, text_size=size.small)
    table.cell(botTable, 1, 0, "", bgcolor=color.rgb(25, 30, 40))
    table.cell(botTable, 2, 0, "TREND SNIPER", bgcolor=color.rgb(25, 30, 40), text_color=color.teal, text_size=size.small)

    table.cell(botTable, 0, 1, "STATE", text_color=color.gray, text_size=size.small)
    table.cell(botTable, 1, 1, stateText, bgcolor=stateColor, text_color=color.white, text_size=size.small)
    table.cell(botTable, 2, 1, na(ep) ? "NO SIGNAL" : "SQUEEZE", bgcolor=color.purple, text_color=color.white, text_size=size.small)

    table.cell(botTable, 0, 2, "ENTRY", text_color=color.gray, text_size=size.small)
    table.cell(botTable, 1, 2, na(ep) ? "-" : str.tostring(ep, "#.##"), text_color=color.white, text_size=size.small)
    table.cell(botTable, 2, 2, na(barsHeld) ? "-" : str.tostring(barsHeld) + " bars", text_color=color.gray, text_size=size.small)

    table.cell(botTable, 0, 3, "STOP", text_color=color.gray, text_size=size.small)
    table.cell(botTable, 1, 3, na(sl) ? "-" : str.tostring(sl, "#.##"), text_color=#ff1744, text_size=size.small)
    table.cell(botTable, 2, 3, na(riskAmt) ? "-" : "risk " + str.tostring(riskAmt, "#.##"), text_color=color.gray, text_size=size.small)

    table.cell(botTable, 0, 4, "TARGETS", text_color=color.gray, text_size=size.small)
    table.cell(botTable, 1, 4, na(ep) ? "-" : str.tostring(targetsReached) + " of 4", bgcolor=color.teal, text_color=color.black, text_size=size.small)
    table.cell(botTable, 2, 4, "TP1-TP4", text_color=color.gray, text_size=size.small)

    table.cell(botTable, 0, 5, "OPEN P/L", text_color=color.gray, text_size=size.small)
    table.cell(botTable, 1, 5, na(openPL) ? "-" : str.tostring(openPL, "#.##") + "R", text_color=na(openPL) ? color.gray : openPL >= 0 ? color.green : color.red, text_size=size.small)
    table.cell(botTable, 2, 5, inTrade ? "LIVE" : "CLOSED", text_color=color.gray, text_size=size.small)

    table.cell(botTable, 0, 6, "SYSTEM", text_color=color.gray, text_size=size.small)
    table.cell(botTable, 1, 6, "AK", bgcolor=color.teal, text_color=color.black, text_size=size.small)
    table.cell(botTable, 2, 6, "TREND SNIPER", text_color=color.white, text_size=size.small)`;
