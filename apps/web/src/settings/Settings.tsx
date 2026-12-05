import { useEffect, useRef, useState } from 'react';
import {
  actionNames,
  actionLabels,
  gamepadMenuLabels,
  type Preferences,
  type Action,
  type GamepadMenuAction,
} from './store';
import { gamepadCodes } from '../input/gamepadCodes';
import { previewAudio } from '../game/audio';
const keyName = (key: string) => key.replace('Key', '').replace('Arrow', '').replace('Digit', '');
type Capture =
  { profile: 'keyboard' | 'gamepad'; action: Action } | { profile: 'gamepadMenu'; action: GamepadMenuAction };
export function Settings({
  prefs,
  onChange,
  onClose,
}: {
  prefs: Preferences;
  onChange: (p: Preferences) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState('input'),
    [capture, setCapture] = useState<Capture | null>(null),
    [pads, setPads] = useState<(Gamepad | null)[]>([]),
    [warning, setWarning] = useState('');
  const ignoredInputs = useRef<Set<string>>(new Set());
  const listen = (binding: Capture) => {
    const pad = navigator.getGamepads?.()[prefs.gamepadIndex];
    ignoredInputs.current = new Set(gamepadCodes(pad, prefs.deadzone));
    setWarning('');
    setCapture(binding);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!capture || (capture.profile !== 'keyboard' && e.code !== 'Escape')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') {
        setCapture(null);
        return;
      }
      if (capture.profile !== 'keyboard') return;
      onChange({ ...prefs, keyboard: { ...prefs.keyboard, [capture.action]: e.code } });
      setCapture(null);
      setWarning(
        e.ctrlKey || e.metaKey || /^(F\d|Tab)/.test(e.code)
          ? 'ブラウザの予約キーと衝突する場合があります。別のキーをおすすめします。'
          : '',
      );
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [capture, prefs, onChange]);
  useEffect(() => {
    const timer = setInterval(() => {
      const list = Array.from(navigator.getGamepads?.() || []);
      setPads(list);
      if (capture && capture.profile !== 'keyboard') {
        const pad = list[prefs.gamepadIndex];
        const held = gamepadCodes(pad, prefs.deadzone);
        for (const code of ignoredInputs.current)
          if (!held.includes(code)) ignoredInputs.current.delete(code);
        const code = gamepadCodes(pad, Math.max(0.65, prefs.deadzone)).find(
          (input) => !ignoredInputs.current.has(input),
        );
        if (!code) return;
        if (capture.profile === 'gamepadMenu') {
          const other = capture.action === 'confirm' ? 'back' : 'confirm';
          const gamepadMenu = { ...prefs.gamepadMenu, [capture.action]: code };
          if (code === prefs.gamepadMenu[other]) gamepadMenu[other] = prefs.gamepadMenu[capture.action];
          onChange({ ...prefs, gamepadMenu });
        } else {
          onChange({ ...prefs, gamepad: { ...prefs.gamepad, [capture.action]: code } });
        }
        setCapture(null);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [capture, prefs, onChange]);
  const number = (
    key: 'dasMs' | 'arrMs' | 'cpuCount' | 'volume' | 'deadzone',
    label: string,
    min: number,
    max: number,
    step = 1,
  ) => (
    <label>
      {label}
      <input
        type={key === 'volume' || key === 'deadzone' ? 'range' : 'number'}
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={prefs[key]}
        onChange={(e) => onChange({ ...prefs, [key]: Math.min(max, Math.max(min, +e.target.value)) })}
      />
    </label>
  );
  return (
    <div className="overlay">
      <div className="modal settings-modal">
        <div className="modal-heading">
          <div>
            <span className="eyebrow">MAKE IT YOURS</span>
            <h2>プレイ設定</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="設定を閉じる">
            ×
          </button>
        </div>
        <div className="tabs">
          {[
            ['input', '操作'],
            ['display', '画面・音'],
            ['solo', 'ソロ'],
            ['connection', '接続'],
          ].map(([id, label]) => (
            <button
              key={id}
              className={tab === id ? 'active' : ''}
              onClick={() => {
                setTab(id);
                setCapture(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === 'input' && (
          <>
            <p>変更は自動保存されます。オンライン対戦では部屋の入力制限が優先されます。</p>
            <div className="form-columns">
              {number('dasMs', 'DAS (ms)', 0, 500)}
              {number('arrMs', 'ARR (ms)', 0, 200)}
            </div>
            <p className="muted">
              DAS：横移動の長押し待ち時間。ARR：連続移動の間隔。両方0で即座に端へ移動します。
            </p>
            <label>
              ゲームパッド
              <select
                value={prefs.gamepadIndex}
                onChange={(e) => onChange({ ...prefs, gamepadIndex: +e.target.value })}
              >
                {pads.filter(Boolean).length ? (
                  pads.map(
                    (p, i) =>
                      p && (
                        <option value={i} key={i}>
                          {p.id}
                        </option>
                      ),
                  )
                ) : (
                  <option value={0}>未接続 — ボタンを押すと認識します</option>
                )}
              </select>
            </label>
            {number('deadzone', `スティックのデッドゾーン (${prefs.deadzone.toFixed(2)})`, 0.1, 0.9, 0.05)}
            <div className="bindings">
              <div className="binding-row heading">
                <span>操作</span>
                <span>キーボード</span>
                <span>ゲームパッド</span>
              </div>
              {actionNames.map((action) => (
                <div className="binding-row" key={action}>
                  <span>{actionLabels[action]}</span>
                  {(['keyboard', 'gamepad'] as const).map((profile) => (
                    <button
                      key={profile}
                      className={`binding-button ${capture?.profile === profile && capture.action === action ? 'listening' : ''}`}
                      onClick={() => listen({ profile, action })}
                    >
                      {capture?.profile === profile && capture.action === action
                        ? '入力待ち…'
                        : keyName(prefs[profile][action])}
                    </button>
                  ))}
                </div>
              ))}
              {(['confirm', 'back'] as const).map((action) => {
                const label = gamepadMenuLabels[action];
                const listening = capture?.profile === 'gamepadMenu' && capture.action === action;
                return (
                  <div className="binding-row" key={action}>
                    <span>{label}</span>
                    <span aria-hidden="true">—</span>
                    <button
                      className={`binding-button${listening ? ' listening' : ''}`}
                      aria-label={`ゲームパッドの${label}：${listening ? '入力待ち' : prefs.gamepadMenu[action]}`}
                      onClick={() => listen({ profile: 'gamepadMenu', action })}
                    >
                      {listening ? '入力待ち…' : prefs.gamepadMenu[action]}
                    </button>
                  </div>
                );
              })}
            </div>
            {warning && <p className="notice">{warning}</p>}
            <p className="muted">
              決定・戻るはゲーム中の割当とは別です。同じ入力を選ぶと入れ替わります。スティックも割当でき、入力待ちは
              Escape で中止できます。
            </p>
          </>
        )}
        {tab === 'display' && (
          <>
            <label>
              <input
                type="checkbox"
                checked={prefs.ghost}
                onChange={(e) => onChange({ ...prefs, ghost: e.target.checked })}
              />
              ゴーストを表示
            </label>
            <label>
              <input
                type="checkbox"
                checked={prefs.pattern}
                onChange={(e) => onChange({ ...prefs, pattern: e.target.checked })}
              />
              ミノに文字・輪郭を表示
            </label>
            <label>
              配色
              <select
                value={prefs.palette}
                onChange={(e) => onChange({ ...prefs, palette: e.target.value as Preferences['palette'] })}
              >
                <option value="classic">クラシック</option>
                <option value="accessible">色覚サポート</option>
              </select>
            </label>
            {number('volume', `効果音 (${Math.round(prefs.volume * 100)}%)`, 0, 1, 0.05)}
            <button
              className="button secondary"
              disabled={prefs.volume === 0}
              onClick={() => void previewAudio(prefs.volume)}
            >
              効果音を確認
            </button>
            <label>
              <input
                type="checkbox"
                checked={prefs.reducedMotion}
                onChange={(e) => onChange({ ...prefs, reducedMotion: e.target.checked })}
              />
              画面の動きを控えめにする
            </label>
          </>
        )}
        {tab === 'solo' && (
          <>
            <label>
              <input
                type="checkbox"
                checked={prefs.endless}
                onChange={(e) => onChange({ ...prefs, endless: e.target.checked })}
              />
              マラソンをエンドレスにする
            </label>
            <label>
              CPUの強さ
              <select
                value={prefs.cpuLevel}
                onChange={(e) => onChange({ ...prefs, cpuLevel: e.target.value as Preferences['cpuLevel'] })}
              >
                <option value="easy">EASY — ゆっくり練習</option>
                <option value="normal">NORMAL — ほどよく対戦</option>
                <option value="hard">HARD — 先読みで勝負</option>
              </select>
            </label>
            {number('cpuCount', 'CPUの人数', 1, 9)}
          </>
        )}
        {tab === 'connection' && (
          <>
            <label>
              ゲスト名
              <input
                maxLength={20}
                value={prefs.displayName}
                onChange={(e) => onChange({ ...prefs, displayName: e.target.value })}
              />
            </label>
            <label>
              対戦サーバーURL
              <input
                value={prefs.wsUrl}
                placeholder="wss://tetris.server-on.net/ws"
                onChange={(e) => onChange({ ...prefs, wsUrl: e.target.value })}
              />
            </label>
            <p>
              通常は初期設定で接続できます。自分でサーバーを立てる場合に変更してください。HTTPSのページでは
              WSS 接続が必要です。
            </p>
          </>
        )}
        <button
          className="button primary wide"
          onClick={() => {
            setCapture(null);
            onClose();
          }}
        >
          保存して閉じる ✓
        </button>
      </div>
    </div>
  );
}
