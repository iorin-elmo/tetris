export function gamepadCodes(pad: Gamepad | null | undefined, deadzone: number): string[] {
  if (!pad?.connected) return [];
  const codes: string[] = [];
  pad.buttons.forEach((button, index) => {
    if (button.pressed) codes.push(`b${index}`);
  });
  pad.axes.forEach((value, index) => {
    if (Math.abs(value) > deadzone) codes.push(`axis${index}${value > 0 ? '+' : '-'}`);
  });
  return codes;
}
