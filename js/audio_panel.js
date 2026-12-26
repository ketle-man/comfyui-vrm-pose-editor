// 音声ファイル(A タブ)と API 設定(S タブ)の UI。サーバー側は pose_audio_server.py
//
// 「選択中の音声」は A タブと Lip Sync 行で共有する。音声ファイルは <output>/vrm_pose_editor/Audio に置かれる。
import { fetchApi } from "./comfy_api.js";
import { getLipLevels, setLipLevels, LIP_LEVEL_DEFAULTS } from "./lip_sync.js";
import { makeT } from "./i18n.js";

// UI 文言(en が基準)。言語は ComfyUI の設定(Comfy.Locale)に従う(i18n.js の makeT)。呼ぶたびに決める
const STRINGS = {
    en: {
        refreshTip: "Refresh the list",
        selectBtn: "✓ Select",
        selectTip: "Use the checked file as the Lip Sync audio",
        playBtn: "▶ Play",
        playTip: "Preview the checked file",
        deleteBtn: "🗑 Delete",
        deleteTip: "Delete all checked audio files",
        checkAll: "All",
        checkAllTip: "Check / uncheck every row",
        checkOne: "Check the audio file to {action}.",
        checkOnlyOne: "Check only one file to {action} (now {count}).",
        selectedName: "Selected: {name}",
        selectedNone: "Selected: none",
        playing: "Playing: {name}",
        playFailed: "Could not play: {msg}",
        confirmDelete: "Delete {count} audio file(s)?\n\n{list}",
        deleteFailed: "Some files could not be deleted: {list}",
        deleted: "Deleted {count} file(s).",
        actSelect: "select",
        selectedDone: "Selected: {name}",
        actPlay: "play",
        checkToDelete: "Check the audio files to delete.",
        loading: "Loading…",
        rowCheckTip: "Include in the action",
        noFiles: "No audio files. Create one with “Create speech from text” in the Lip Sync section.",
        fileCount: "{count} file(s) · {dir}",
        listFailed: "Could not load the list: {msg}",
        apiTitle: "API settings",
        lemonadeTitle: "Lemonade (speech / Kokoro)",
        voiceJa: " (Japanese)",
        voiceEn: " (English)",
        voicevoxTitle: "VOICEVOX (speech)",
        refreshSpeakers: "Refresh speakers",
        refreshSpeakersTip: "Get the speaker list from VOICEVOX",
        engineLemonade: "Lemonade (Kokoro)",
        save: "Save",
        saveTip: "Save the API settings",
        test: "Test connection",
        testTip: "Connect to the selected engine",
        savedAt: "Saved to: output/vrm_pose_editor/api_settings.json (ComfyUI's output folder)",
        voiceLabel: "Voice (default voice)",
        speakerLabel: "Speaker (default voice)",
        lipLevelTitle: "Mouth shape (shape key) levels",
        reset: "Default",
        resetTip: "Reset to the default ({value})",
        lipTextLabel: "Play from text (T): mouth opening",
        lipTextHint: "0–1. Higher opens the mouth wider. Keyframe T uses the same value",
        lipAudioLabel: "Play the selected audio (A): volume multiplier",
        lipAudioHint: "0–3. Higher opens the mouth even for quiet voices (capped at 1). Keyframe A uses the same value",
        engineLabel: "Engine",
        speakersLoaded: "Got {count} speaker(s).",
        speakersFailed: "Could not get the speaker list: {msg}",
        speakersLoading: "Getting the speaker list…",
        saveFailed: "Could not save: {msg}",
        settingsLoadFailed: "Could not load the settings: {msg}",
        saving: "Saving…",
        saved: "Saved.",
        testing: "Testing the connection…",
        testOk: "Connected ({status})",
        testFailed: "Could not connect: {error}",
        testError: "Connection test failed: {msg}",
        endpointLabel: "Connects to",
        endpointHint: "Fixed to this PC. To change the port, put tts_endpoints.json in the node's folder and restart ComfyUI (see the README)",
        err_empty_text: "The text is empty",
        err_text_too_long: "The text must be {max} characters or fewer",
        err_bad_speaker: "The VOICEVOX speaker ID must be a number",
        err_generate_failed: "Could not create the audio (see the server log)",
        err_connect_failed: "see the server log",
        err_speakers_failed: "see the server log",
        err_bad_settings: "The settings are invalid",
        err_bad_value: "{key} is empty or too long",
    },
    ja: {
        refreshTip: "一覧を更新",
        selectBtn: "✓ 選択",
        selectTip: "チェックした 1 件を Lip Sync の音声に選ぶ",
        playBtn: "▶ 再生",
        playTip: "チェックした 1 件を試聴する",
        deleteBtn: "🗑 削除",
        deleteTip: "チェックしたすべての音声を削除する",
        checkAll: "全選択",
        checkAllTip: "すべての行をチェック / 解除",
        checkOne: "{action}する音声にチェックを入れてください。",
        checkOnlyOne: "{action}は 1 件だけチェックしてください（現在 {count} 件）。",
        selectedName: "選択中: {name}",
        selectedNone: "選択中: なし",
        playing: "再生中: {name}",
        playFailed: "再生できませんでした: {msg}",
        confirmDelete: "{count} 件の音声ファイルを削除しますか？\n\n{list}",
        deleteFailed: "削除できなかった音声があります: {list}",
        deleted: "{count} 件を削除しました。",
        actSelect: "選択",
        selectedDone: "選択しました: {name}",
        actPlay: "再生",
        checkToDelete: "削除する音声にチェックを入れてください。",
        loading: "読み込み中…",
        rowCheckTip: "操作の対象にする",
        noFiles: "音声ファイルがありません。Lip Sync 欄の「テキストから音声を作成」で作れます。",
        fileCount: "{count} 件 · {dir}",
        listFailed: "一覧を読み込めませんでした: {msg}",
        apiTitle: "API 設定",
        lemonadeTitle: "Lemonade（音声作成 / Kokoro）",
        voiceJa: "（日本語）",
        voiceEn: "（英語）",
        voicevoxTitle: "VOICEVOX（音声作成）",
        refreshSpeakers: "話者を更新",
        refreshSpeakersTip: "VOICEVOX から話者一覧を取得する",
        engineLemonade: "Lemonade（Kokoro）",
        save: "保存",
        saveTip: "API 設定を保存する",
        test: "接続テスト",
        testTip: "選択中のエンジンに接続する",
        savedAt: "保存先: output/vrm_pose_editor/api_settings.json（ComfyUI の output フォルダ）",
        voiceLabel: "Voice（既定の声）",
        speakerLabel: "話者（既定の声）",
        lipLevelTitle: "口形（シェイプキー）のレベル",
        reset: "既定",
        resetTip: "既定値（{value}）に戻す",
        lipTextLabel: "テキストで再生（T）: 口の開き",
        lipTextHint: "0〜1。大きいほど口が大きく開く。キーフレームの T も同じ値を使う",
        lipAudioLabel: "選択中の音声で再生（A）: 音量の倍率",
        lipAudioHint: "0〜3。大きいほど小さい声でも口が開く（結果は 1 で頭打ち）。キーフレームの A も同じ値を使う",
        engineLabel: "使用するエンジン",
        speakersLoaded: "話者 {count} 件を取得しました。",
        speakersFailed: "話者一覧を取得できませんでした: {msg}",
        speakersLoading: "話者一覧を取得中…",
        saveFailed: "保存できませんでした: {msg}",
        settingsLoadFailed: "設定を読み込めませんでした: {msg}",
        saving: "保存中…",
        saved: "保存しました。",
        testing: "接続テスト中…",
        testOk: "接続OK（{status}）",
        testFailed: "接続できませんでした: {error}",
        testError: "接続テストに失敗: {msg}",
        endpointLabel: "接続先",
        endpointHint: "この PC に固定です。ポートを変えるときは、ノードのフォルダに tts_endpoints.json を置いて ComfyUI を再起動してください（README 参照）",
        err_empty_text: "テキストが空です",
        err_text_too_long: "テキストは {max} 文字以内にしてください",
        err_bad_speaker: "VOICEVOX の話者 ID は数字で指定してください",
        err_generate_failed: "音声の作成に失敗しました（サーバーのログを確認してください）",
        err_connect_failed: "サーバーのログを確認してください",
        err_speakers_failed: "サーバーのログを確認してください",
        err_bad_settings: "設定が不正です",
        err_bad_value: "{key} が空、または長すぎます",
    },
};
const tr = (key, vars) => makeT(STRINGS)(key, vars);

// サーバーのエラー({error, code, params})を画面の言語にする。訳の無いコードはサーバーの英語のまま
function serverError(data, res) {
    const key = `err_${data?.code}`;
    const text = tr(key, data?.params);
    return text !== key ? text : (data?.error ?? `HTTP ${res.status}`);
}

// ---- 選択中の音声(A タブ・Lip Sync 行で共有) ----
let _selected = null;
const _selectedListeners = new Set();
export function getSelectedAudio() { return _selected; }
export function setSelectedAudio(name) {
    _selected = name ?? null;
    _selectedListeners.forEach(fn => fn(_selected));
}
export function onSelectedAudioChange(fn) {
    _selectedListeners.add(fn);
    return () => _selectedListeners.delete(fn);
}

// ---- 音声一覧の更新通知(音声を新しく作成したときに A タブを更新する) ----
const _listListeners = new Set();
export function onAudioListChange(fn) {
    _listListeners.add(fn);
    return () => _listListeners.delete(fn);
}
function notifyAudioListChange() {
    _listListeners.forEach(fn => fn());
}

// ---- サーバー呼び出し ----
// text から音声を作成し、保存されたファイル名を返す。voice を省略するとサーバー側の既定の声を使う
export async function generateSpeech(text, voice) {
    const res = await fetchApi("/pose_editor/tts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(serverError(data, res));
    notifyAudioListChange();
    return data.name;
}

// 保存済みの音声を File として取得する(Lip Sync の再生・A タブの試聴に使う)
export async function fetchAudioFile(name) {
    const res = await fetchApi(`/pose_editor/audio/file/${encodeURIComponent(name)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    return new File([blob], name, { type: blob.type || "audio/mpeg" });
}

// ---- 小さな UI 部品 ----
function el(tag, style, text) {
    const e = document.createElement(tag);
    e.style.cssText = style;
    if (text !== undefined) e.textContent = text;
    return e;
}
function smallBtn(label, bg, title) {
    const b = el("button", `padding:4px 9px;background:${bg};color:#fff;border:none;border-radius:4px;` +
                           "cursor:pointer;font-size:11px;font-weight:bold;white-space:nowrap;", label);
    b.title = title ?? "";
    return b;
}
function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// ================================================================
// A タブ: 音声ファイルの一覧。操作は上部の共通ツールバーに集約し、
// 行のチェックボックスで対象を選ぶ
//   ・選択 / 再生: チェックが 1 件のとき、その音声を対象にする
//   ・削除: チェックしたすべての音声を削除する
// ================================================================
export function buildAudioTab() {
    const root = el("div", "display:none;flex-direction:column;flex:1;overflow:hidden;");

    // 上部: タイトル・更新
    const head = el("div", "display:flex;align-items:center;gap:6px;padding:7px 10px;" +
                           "border-bottom:1px solid #2a2a4a;flex-shrink:0;");
    const title = el("span", "font-size:12px;font-weight:bold;color:#aaa;flex:1;", "Audio");
    const refreshBtn = smallBtn("↻", "#333344", tr("refreshTip"));
    head.append(title, refreshBtn);

    // 共通ツールバー: 選択・再生・削除・全選択
    const toolbar = el("div", "display:flex;align-items:center;gap:6px;padding:6px 10px;flex-wrap:wrap;" +
                              "border-bottom:1px solid #2a2a4a;flex-shrink:0;");
    const selectBtn = smallBtn(tr("selectBtn"), "#3a6a1a", tr("selectTip"));
    const playBtn = smallBtn(tr("playBtn"), "#2a6a8a", tr("playTip"));
    const deleteBtn = smallBtn(tr("deleteBtn"), "#6a2a2a", tr("deleteTip"));
    const allBtn = smallBtn(tr("checkAll"), "#333344", tr("checkAllTip"));
    toolbar.append(selectBtn, playBtn, deleteBtn, allBtn);

    const selLabel = el("div", "font-size:11px;color:#8fd;padding:6px 10px;border-bottom:1px solid #2a2a4a;" +
                               "word-break:break-all;flex-shrink:0;");
    const list = el("div", "flex:1;overflow-y:auto;padding:6px 8px;display:flex;flex-direction:column;gap:4px;");
    const status = el("div", "font-size:11px;color:#888;padding:4px 10px;flex-shrink:0;");
    root.append(head, toolbar, selLabel, list, status);

    let previewAudio = null;
    let files = [];                      // 現在の一覧(サーバーの順)
    const rows = new Map();              // name -> { row, check }

    const checkedNames = () => files.map(f => f.name).filter(n => rows.get(n)?.check.checked);

    // ツールバーの有効・無効をチェック状態に合わせる(無効のボタンはグレーアウトして押せない)
    function setEnabled(btn, on) {
        btn.disabled = !on;
        btn.style.opacity = on ? "1" : "0.35";
        btn.style.cursor = on ? "pointer" : "not-allowed";
    }
    function updateToolbar() {
        const count = checkedNames().length;
        setEnabled(selectBtn, count === 1);
        setEnabled(playBtn, count === 1);
        setEnabled(deleteBtn, count >= 1);
        setEnabled(allBtn, files.length > 0);
    }

    // チェックが 1 件だけならその名前、それ以外は null(メッセージを出す)
    function singleChecked(actionLabel) {
        const names = checkedNames();
        if (names.length !== 1) {
            status.textContent = names.length === 0
                ? tr("checkOne", { action: actionLabel })
                : tr("checkOnlyOne", { action: actionLabel, count: names.length });
            return null;
        }
        return names[0];
    }

    function renderSelected(name) {
        selLabel.textContent = name ? tr("selectedName", { name }) : tr("selectedNone");
        rows.forEach(({ row }, n) => {
            row.style.background = n === name ? "#1f3a2a" : "#1c1c2c";
        });
    }

    async function playName(name) {
        try {
            const file = await fetchAudioFile(name);
            if (previewAudio) previewAudio.pause();
            previewAudio = new Audio(URL.createObjectURL(file));
            await previewAudio.play();
            status.textContent = tr("playing", { name });
        } catch (e) {
            status.textContent = tr("playFailed", { msg: e.message });
        }
    }

    async function deleteNames(names) {
        if (!confirm(tr("confirmDelete", { count: names.length, list: names.join("\n") }))) return;
        let failed = [];
        for (const name of names) {
            try {
                const res = await fetchApi("/pose_editor/audio/delete", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ name }),
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                if (getSelectedAudio() === name) setSelectedAudio(null);
            } catch (e) {
                failed.push(name);
            }
        }
        await refresh();
        status.textContent = failed.length
            ? tr("deleteFailed", { list: failed.join(", ") })
            : tr("deleted", { count: names.length });
    }

    selectBtn.onclick = () => {
        const name = singleChecked(tr("actSelect"));
        if (!name) return;
        setSelectedAudio(name);
        // 選択が決まったらチェックは外す(選択中はハイライトで分かるため)
        rows.forEach(({ check }) => { check.checked = false; });
        updateToolbar();
        status.textContent = tr("selectedDone", { name });
    };
    playBtn.onclick = () => {
        const name = singleChecked(tr("actPlay"));
        if (name) playName(name);
    };
    deleteBtn.onclick = () => {
        const names = checkedNames();
        if (names.length === 0) {
            status.textContent = tr("checkToDelete");
            return;
        }
        deleteNames(names);
    };
    allBtn.onclick = () => {
        const allOn = files.length > 0 && files.every(f => rows.get(f.name)?.check.checked);
        rows.forEach(({ check }) => { check.checked = !allOn; });
        updateToolbar();
    };

    async function refresh() {
        status.textContent = tr("loading");
        try {
            const res = await fetchApi("/pose_editor/audio/list");
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            files = data.files;
            list.replaceChildren();
            rows.clear();
            for (const f of files) {
                const row = el("div", "display:flex;align-items:center;gap:6px;padding:5px 6px;" +
                                       "border:1px solid #2a2a4a;border-radius:4px;background:#1c1c2c;");
                const check = document.createElement("input");
                check.type = "checkbox";
                check.style.cssText = "flex-shrink:0;cursor:pointer;";
                check.title = tr("rowCheckTip");
                check.onchange = updateToolbar;
                const nameEl = el("div", "flex:1;min-width:0;font-size:11px;color:#ddd;overflow:hidden;" +
                                         "text-overflow:ellipsis;white-space:nowrap;cursor:pointer;", f.name);
                nameEl.title = f.name;
                nameEl.onclick = () => { check.checked = !check.checked; updateToolbar(); };
                const sizeEl = el("div", "font-size:10px;color:#888;flex-shrink:0;", formatSize(f.size));
                row.append(check, nameEl, sizeEl);
                list.append(row);
                rows.set(f.name, { row, check });
            }
            renderSelected(getSelectedAudio());
            updateToolbar();
            status.textContent = files.length === 0
                ? tr("noFiles")
                : tr("fileCount", { count: files.length, dir: data.dir });
        } catch (e) {
            status.textContent = tr("listFailed", { msg: e.message });
        }
    }

    refreshBtn.onclick = () => refresh();
    onSelectedAudioChange(renderSelected);
    onAudioListChange(() => { if (root.style.display !== "none") refresh(); });
    updateToolbar();

    return { el: root, refresh };
}

// ================================================================
// S タブ: API 設定(Lemonade など)
// ================================================================
export function buildSettingsTab() {
    const root = el("div", "display:none;flex-direction:column;flex:1;overflow:hidden;");

    const head = el("div", "display:flex;align-items:center;gap:6px;padding:7px 10px;" +
                           "border-bottom:1px solid #2a2a4a;flex-shrink:0;");
    head.append(el("span", "font-size:12px;font-weight:bold;color:#aaa;flex:1;", tr("apiTitle")));

    const body = el("div", "flex:1;overflow-y:auto;padding:10px;display:flex;flex-direction:column;gap:8px;");

    const sectionTitle = el("div", "font-size:11px;font-weight:bold;color:#8fd;", tr("lemonadeTitle"));
    const inputStyle = "width:100%;box-sizing:border-box;background:#111;border:1px solid #444;color:#ddd;" +
                       "padding:4px 7px;border-radius:4px;font-size:12px;";
    // 接続先は表示だけ。画面から変えられるとサーバーに任意の宛先へ通信させられるため(pose_audio_server.py)
    const endpointView = () => el("div", "font-size:12px;color:#ddd;user-select:text;");
    const baseUrl = endpointView();
    const model = el("input", inputStyle);
    model.placeholder = "kokoro-v1";

    // Lemonade（Kokoro）で動作を確認済みの声。一覧を返す API が無いため、ここに固定で並べる
    const VOICES = ["jf_alpha", "jf_gongitsune", "jf_nezumi", "jf_tebukuro", "jm_kumo", "af_heart", "af_bella", "bf_emma"];
    const voice = el("select", inputStyle);
    const setVoiceOptions = (current) => {
        const names = VOICES.includes(current) || !current ? VOICES : [current, ...VOICES];
        voice.replaceChildren(...names.map(v => {
            const opt = document.createElement("option");
            opt.value = v;
            opt.textContent = v + (v.startsWith("j") ? tr("voiceJa") : v.startsWith("a") || v.startsWith("b") ? tr("voiceEn") : "");
            return opt;
        }));
        voice.value = current || VOICES[0];
    };
    setVoiceOptions("");

    const field = (label, input) => {
        const wrap = el("div", "display:flex;flex-direction:column;gap:3px;");
        wrap.append(el("div", "font-size:11px;color:#aaa;", label), input);
        return wrap;
    };

    // VOICEVOX: 話者一覧はエンジンから取得する(/pose_editor/tts/speakers)
    const vvSectionTitle = el("div", "font-size:11px;font-weight:bold;color:#8fd;", tr("voicevoxTitle"));
    const vvBaseUrl = endpointView();
    const vvSpeaker = el("select", inputStyle);
    let vvSpeakerId = "";
    const setSpeakerOptions = (speakers, current) => {
        const list = speakers.some(s => s.id === current) || !current
            ? speakers : [{ id: current, name: `ID ${current}` }, ...speakers];
        vvSpeaker.replaceChildren(...list.map(s => {
            const opt = document.createElement("option");
            opt.value = s.id;
            opt.textContent = s.name;
            return opt;
        }));
        if (list.length) vvSpeaker.value = current || list[0].id;
    };
    const reloadBtn = smallBtn(tr("refreshSpeakers"), "#333344", tr("refreshSpeakersTip"));

    const engine = el("select", inputStyle);
    for (const [value, label] of [["lemonade", tr("engineLemonade")], ["voicevox", "VOICEVOX"]]) {
        const opt = document.createElement("option");
        opt.value = value;
        opt.textContent = label;
        engine.append(opt);
    }

    const btnRow = el("div", "display:flex;gap:6px;flex-wrap:wrap;");
    const saveBtn = smallBtn(tr("save"), "#3a6a1a", tr("saveTip"));
    const testBtn = smallBtn(tr("test"), "#333344", tr("testTip"));
    btnRow.append(saveBtn, testBtn);

    const status = el("div", "font-size:11px;color:#888;white-space:pre-wrap;word-break:break-all;");
    const note = el("div", "font-size:10px;color:#666;",
                    tr("savedAt"));
    const endpointNote = el("div", "font-size:10px;color:#666;", tr("endpointHint"));

    const lemonadeBox = el("div", "display:flex;flex-direction:column;gap:8px;");
    lemonadeBox.append(sectionTitle, field(tr("endpointLabel"), baseUrl), field("Model", model),
                       field(tr("voiceLabel"), voice));
    const voicevoxBox = el("div", "display:flex;flex-direction:column;gap:8px;");
    voicevoxBox.append(vvSectionTitle, field(tr("endpointLabel"), vvBaseUrl), field(tr("speakerLabel"), vvSpeaker), reloadBtn);
    const updateEngineVisibility = () => {
        lemonadeBox.style.display = engine.value === "lemonade" ? "flex" : "none";
        voicevoxBox.style.display = engine.value === "voicevox" ? "flex" : "none";
    };
    engine.onchange = updateEngineVisibility;

    // 口形（シェイプキー aa/ih/ou/ee/oh）の開きレベル。変更はすぐ反映され、このブラウザに保存される
    const lipTitle = el("div", "font-size:11px;font-weight:bold;color:#8fd;margin-top:6px;border-top:1px solid #2a2a4a;padding-top:10px;",
                        tr("lipLevelTitle"));
    const levelRow = (label, hint, key, min, max, step, digits) => {
        const wrap = el("div", "display:flex;flex-direction:column;gap:3px;");
        const value = el("span", "color:#8fd;");
        const range = el("input", "width:100%;");
        range.type = "range";
        Object.assign(range, { min, max, step });
        range.value = getLipLevels()[key];
        const render = () => { value.textContent = Number(range.value).toFixed(digits); };
        render();
        range.oninput = () => { setLipLevels({ [key]: Number(range.value) }); render(); };
        const resetBtn = smallBtn(tr("reset"), "#333344", tr("resetTip", { value: LIP_LEVEL_DEFAULTS[key] }));
        resetBtn.onclick = () => { range.value = LIP_LEVEL_DEFAULTS[key]; range.oninput(); };
        const top = el("div", "display:flex;align-items:center;gap:6px;font-size:11px;color:#aaa;");
        const labelEl = el("span", "flex:1;", label);
        top.append(labelEl, value, resetBtn);
        wrap.append(top, range, el("div", "font-size:10px;color:#666;", hint));
        return wrap;
    };
    const levelBox = el("div", "display:flex;flex-direction:column;gap:8px;");
    levelBox.append(
        lipTitle,
        levelRow(tr("lipTextLabel"), tr("lipTextHint"), "text", 0, 1, 0.05, 2),
        levelRow(tr("lipAudioLabel"), tr("lipAudioHint"), "audio", 0, 3, 0.1, 1),
    );

    body.append(field(tr("engineLabel"), engine), lemonadeBox, voicevoxBox, endpointNote, btnRow, status, levelBox, note);
    root.append(head, body);

    function fill(settings) {
        engine.value = settings.engine ?? "lemonade";
        baseUrl.textContent = settings.lemonade.base_url ?? "";
        model.value = settings.lemonade.model ?? "";
        setVoiceOptions(settings.lemonade.voice ?? "");
        vvBaseUrl.textContent = settings.voicevox.base_url ?? "";
        vvSpeakerId = settings.voicevox.speaker ?? "";
        setSpeakerOptions([], vvSpeakerId);
        updateEngineVisibility();
    }

    // 話者一覧の取得。失敗しても保存済みの話者 ID は選択肢に残す
    async function loadSpeakers() {
        try {
            const res = await fetchApi("/pose_editor/tts/speakers");
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(serverError(data, res));
            setSpeakerOptions(data.speakers, vvSpeaker.value || vvSpeakerId);
            status.textContent = tr("speakersLoaded", { count: data.speakers.length });
        } catch (e) {
            status.textContent = tr("speakersFailed", { msg: e.message });
        }
    }
    reloadBtn.onclick = async () => {
        status.textContent = tr("speakersLoading");
        await loadSpeakers();
    };

    async function load() {
        try {
            const res = await fetchApi("/pose_editor/tts/settings");
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            fill(data.settings);
            status.textContent = "";
            if (data.settings.engine === "voicevox") await loadSpeakers();
        } catch (e) {
            status.textContent = tr("settingsLoadFailed", { msg: e.message });
        }
    }

    saveBtn.onclick = async () => {
        status.textContent = tr("saving");
        try {
            const res = await fetchApi("/pose_editor/tts/settings", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    engine: engine.value,
                    lemonade: { model: model.value, voice: voice.value },
                    voicevox: { speaker: vvSpeaker.value || vvSpeakerId || "3" },
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(serverError(data, res));
            const keep = vvSpeaker.value;
            const options = [...vvSpeaker.options].map(o => ({ id: o.value, name: o.textContent }));
            fill(data.settings);
            setSpeakerOptions(options, keep);
            status.textContent = tr("saved");
        } catch (e) {
            status.textContent = tr("saveFailed", { msg: e.message });
        }
    };

    testBtn.onclick = async () => {
        status.textContent = tr("testing");
        try {
            const res = await fetchApi("/pose_editor/tts/health");
            const data = await res.json();
            status.textContent = data.ok
                ? tr("testOk", { status: data.status })
                : tr("testFailed", { error: serverError(data, res) });
        } catch (e) {
            status.textContent = tr("testError", { msg: e.message });
        }
    };

    return { el: root, refresh: load };
}
