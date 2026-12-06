const KEYS = {
  KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down",
  KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
};
const NEUTRAL = [0, 0];
const EDITABLE = "input, select, textarea, [contenteditable]";
const SOURCES = { pointer: "虚拟摇杆", keyboard: "键盘", gamepad: "手柄", pose: "姿态微调" };

function stickAxes(turn, forward, deadZone = 0) {
  const distance = Math.hypot(turn, forward);
  if (distance <= deadZone) return NEUTRAL;
  const scale = Math.min(1, (distance - deadZone) / (1 - deadZone)) / distance;
  return [turn * scale, forward * scale];
}

function directionAxes(directions) {
  return stickAxes(
    Number(directions.has("right")) - Number(directions.has("left")),
    Number(directions.has("up")) - Number(directions.has("down")),
  );
}

export function createDriveInput({ driveBlock, sendHold, driveData, onError, allowDialog, keyboard=true }) {
  let root, joystick, poseHold, thumb, keys, inputStatus, gamepadUI;
  let motion = null, axes = NEUTRAL, pointer = null, poseKey = null;
  let holdTimer, gamepadTimer, sending = false;
  let gamepadIndex = null, gamepadReady = false, gamepadSeenInput = false;
  const pressed = new Set();

  function showStatus(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }

  function render() {
    if (!joystick) return;
    const [turn, forward] = axes;
    thumb.style.setProperty("--stick-x", `${turn * 33}%`);
    thumb.style.setProperty("--stick-y", `${-forward * 33}%`);
    joystick.classList.toggle("active", motion !== null && motion.source !== "pose");
    poseHold?.classList.toggle("active", motion?.source === "pose");
    const directions = new Set([...pressed].map(key => KEYS[key]));
    for (const key of keys) key.classList.toggle("held", directions.has(key.dataset.driveKey));
    showStatus(inputStatus, motion ? SOURCES[motion.source] : "输入已回中");
  }

  function endMotion() {
    if (motion) {
      const { gesture } = motion;
      motion = null;
      clearInterval(holdTimer);
      sendHold({ active: false, gesture }).catch(() => {});
    }
    axes = NEUTRAL;
    render();
  }

  function stop() {
    pressed.clear();
    gamepadReady = false;
    const captured = pointer;
    poseKey = null;
    pointer = null;
    if (captured?.target.hasPointerCapture(captured.id)) captured.target.releasePointerCapture(captured.id);
    endMotion();
  }

  function canDrive() {
    const dialog=document.querySelector("dialog[open]");
    return (root || gamepadUI) && !driveBlock() && document.hasFocus() && !document.hidden &&
      (!dialog || allowDialog?.(dialog));
  }

  async function tick() {
    const active = motion;
    if (!active || sending) return;
    if (!canDrive()) {
      stop();
      return;
    }
    sending = true;
    try {
      await sendHold({ active: true, gesture: active.gesture, data: driveData(axes) });
    } catch (error) {
      if (motion === active) {
        stop();
        onError(error);
      }
    } finally {
      sending = false;
    }
  }

  function applyAxes(source, next) {
    const changed = axes[0] !== next[0] || axes[1] !== next[1];
    axes = next;
    if (!motion) {
      motion = { source, gesture: crypto.randomUUID() };
      holdTimer = setInterval(tick, 60);
      tick();
    } else if (source === "gamepad" && !changed) {
      return;
    }
    render();
  }

  function updatePointer(event) {
    const rect = joystick.getBoundingClientRect();
    const radius = rect.width * 0.33;
    const x = event.clientX - (rect.left + rect.width / 2);
    const y = rect.top + rect.height / 2 - event.clientY;
    applyAxes("pointer", stickAxes(x / radius, y / radius, 0.06));
  }

  function showGamepad(status, label, hint, pad, reading = NEUTRAL) {
    const ui = gamepadUI;
    if (ui.container.dataset.status !== status) ui.container.dataset.status = status;
    showStatus(ui.status, label);
    showStatus(ui.hint, hint);
    ui.device.hidden = ui.axes.hidden = !pad;
    if (!pad) return;
    const name = (pad.id ?? "").replace(/\s*\(STANDARD GAMEPAD.*$/i, "").trim();
    showStatus(ui.device, name || "手柄");
    for (const [index, { marker, value }] of ui.meters.entries()) {
      const percent = Math.round(Math.max(-1, Math.min(1, reading[index])) * 100);
      const text = `${percent > 0 ? "+" : ""}${percent}%`;
      if (value.textContent === text) continue;
      marker.style.setProperty("--axis-position", `${50 + percent / 2}%`);
      value.textContent = text;
    }
  }

  function pollGamepad() {
    let pads;
    try {
      pads = Array.from(navigator.getGamepads()).filter(pad => pad?.connected);
    } catch {
      if (motion?.source === "gamepad") stop();
      showGamepad("unavailable", "浏览器未提供输入", "请在 Chrome 打开控制台。");
      return;
    }
    const pad = pads.find(candidate => candidate.mapping === "standard" && candidate.index === gamepadIndex)
      ?? pads.find(candidate => candidate.mapping === "standard") ?? pads[0];
    if ((pad?.index ?? null) !== gamepadIndex) {
      if (motion?.source === "gamepad") endMotion();
      gamepadIndex = pad?.index ?? null;
      gamepadReady = false;
      gamepadSeenInput = false;
    }
    if (!pad) {
      showGamepad("waiting", "等待识别", "在 Mac 连接手柄，点一下此页，再按手柄任意键。");
      return;
    }
    const raw = [pad.axes[0] ?? 0, -(pad.axes[1] ?? 0)];
    if (pad.mapping !== "standard") {
      if (motion?.source === "gamepad") endMotion();
      gamepadReady = false;
      showGamepad("unmapped", "已识别 · 布局未映射", "这里显示浏览器读取的前两轴，驾驶需要标准手柄布局。", pad, raw);
      return;
    }
    const directions = new Set(["up", "down", "left", "right"].filter((_, i) => pad.buttons[12 + i]?.pressed));
    const stick = stickAxes(...raw, 0.16);
    const dpad = directionAxes(directions);
    const next = stick === NEUTRAL ? dpad : stick;
    if (next !== NEUTRAL) gamepadSeenInput = true;
    const block = driveBlock() || (!canDrive() ? "请将焦点切回控制台" : "");
    const busy = motion && motion.source !== "gamepad";
    if (block || busy) {
      gamepadReady = false;
    } else if (next === NEUTRAL) {
      if (motion?.source === "gamepad") endMotion();
      gamepadReady = true;
    } else if (gamepadReady) {
      applyAxes("gamepad", next);
    }
    const feedback = gamepadSeenInput ? "已收到手柄输入" : "推动左摇杆或按十字键";
    const gate = block || (busy ? "当前由另一种输入控制" : "");
    const hint = gate ? `${feedback} · ${gate}` :
      gamepadReady ? feedback : `${feedback} · 请先将手柄摇杆回中`;
    showGamepad("connected", "已连接", hint, pad, stick === NEUTRAL && dpad !== NEUTRAL ? dpad : raw);
  }

  function bindPointer(target, start) {
    target.addEventListener("pointerdown", event => {
      if (event.button !== 0 || motion || !canDrive()) return;
      event.preventDefault();
      pointer = { target, id: event.pointerId };
      target.setPointerCapture(event.pointerId);
      start(event);
    });
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
      target.addEventListener(name, event => {
        if (pointer?.id === event.pointerId && pointer.target === target) stop();
      });
    }
  }

  function bind(element, poseButton, gamepad) {
    stop();
    clearInterval(gamepadTimer);
    root = element;
    gamepadIndex = null;
    joystick = root?.querySelector("[data-drive-stick]");
    poseHold = poseButton;
    thumb = root?.querySelector("[data-stick-thumb]");
    keys = root?.querySelectorAll("[data-drive-key]");
    inputStatus = root?.querySelector("[data-input-status]");
    gamepadUI = null;
    if (gamepad) gamepadUI = {
      container: gamepad,
      status: gamepad.querySelector("[data-gamepad-status]"),
      hint: gamepad.querySelector("[data-gamepad-hint]"),
      device: gamepad.querySelector("[data-gamepad-device]"),
      axes: gamepad.querySelector("[data-gamepad-axes]"),
      meters: Array.from(gamepad.querySelectorAll("[data-gamepad-axis]"), row => ({
        marker: row.querySelector("i"), value: row.querySelector(".gamepad-axis-value"),
      })),
    };
    gamepadSeenInput = false;
    if (joystick) {
      bindPointer(joystick, updatePointer);
      joystick.addEventListener("pointermove", event => {
        if (pointer?.id === event.pointerId && pointer.target === joystick) updatePointer(event);
      });
    }
    if (poseHold) {
      bindPointer(poseHold, () => applyAxes("pose", NEUTRAL));
      poseHold.addEventListener("keydown", event => {
        if (event.code !== "Space" && event.code !== "Enter") return;
        event.preventDefault();
        if (event.repeat || motion || !canDrive()) return;
        poseKey = event.code;
        applyAxes("pose", NEUTRAL);
      });
      poseHold.addEventListener("blur", () => {
        if (poseKey) stop();
      });
      poseHold.closest("details")?.addEventListener("toggle", event => {
        if (!event.currentTarget.open && motion?.source === "pose") stop();
      });
    }
    if(gamepadUI){
      gamepadTimer = setInterval(() => {
        if (motion && !canDrive()) stop();
        pollGamepad();
      }, 33);
      pollGamepad();
    }
    render();
  }

  window.addEventListener("keydown", event => {
    const { code } = event;
    if (!keyboard || !root || !Object.hasOwn(KEYS, code) || !canDrive() || event.metaKey || event.altKey || event.ctrlKey
        || event.target.closest?.(EDITABLE)) return;
    event.preventDefault();
    if (event.repeat || (motion && motion.source !== "keyboard")) return;
    pressed.add(code);
    applyAxes("keyboard", directionAxes(new Set([...pressed].map(key => KEYS[key]))));
  });
  window.addEventListener("keyup", event => {
    if (event.code === poseKey) stop();
    if (!pressed.delete(event.code)) return;
    if (!pressed.size) endMotion();
    else applyAxes("keyboard", directionAxes(new Set([...pressed].map(key => KEYS[key]))));
  });
  window.addEventListener("gamepaddisconnected", event => {
    if (event.gamepad.index !== gamepadIndex) return;
    if (motion?.source === "gamepad") stop();
    gamepadReady = false;
    gamepadIndex = null;
    gamepadSeenInput = false;
  });
  window.addEventListener("blur", stop);
  window.addEventListener("pagehide", stop);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  document.addEventListener("focusin", event => {
    if (motion?.source === "keyboard" && event.target.closest?.(EDITABLE)) stop();
  });

  return { bind, stop };
}
