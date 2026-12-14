// Hardcoded client-side defaults.
export const config = {
  // Calculator window starts closed on desktop until toggled via taskbar `calc`
  // (keeps the desktop clean for visual games; 1 click opens Programmer calc).
  calculatorOpenByDefault: false,
};

// Challenge types deselected by default if no room preset is loaded.
export const disabledByDefault = new Set(['xor']);
