export const FONE_TENANT_CODE = '45801967';

export const FONE = {
  bg: '#080808',
  card: '#161616',
  border: '#2C2C2C',
  text: '#ffffff',
  textSub: '#dddddd',
  textMuted: '#888888',
  gold: '#C9A84C',
  navBg: '#161616',
} as const;

export function isFoneTenant(code: string): boolean {
  return code === FONE_TENANT_CODE;
}

export function foneLiffTheme() {
  return {
    accentColor: FONE.gold,
    backgroundColor: FONE.bg,
    navBg: FONE.navBg,
    eventCardBg: FONE.card,
    borderColor: FONE.border,
  };
}

export const FONE_CSS = `
.fone-theme,.fone-liff{background-color:${FONE.bg}!important;color:${FONE.text};}
.fone-theme .bg-white,.fone-liff .bg-white{background-color:${FONE.card}!important;}
.fone-theme .bg-gray-50,.fone-liff .bg-gray-50{background-color:#111111!important;}
.fone-theme .bg-gray-100,.fone-liff .bg-gray-100{background-color:#1a1a1a!important;}
.fone-theme .bg-gray-200,.fone-liff .bg-gray-200{background-color:#222222!important;}
.fone-theme .border-gray-200,.fone-liff .border-gray-200{border-color:${FONE.border}!important;}
.fone-theme .border-gray-100,.fone-liff .border-gray-100{border-color:${FONE.border}!important;}
.fone-theme .text-gray-900,.fone-liff .text-gray-900{color:${FONE.text}!important;}
.fone-theme .text-gray-800,.fone-liff .text-gray-800{color:${FONE.textSub}!important;}
.fone-theme .text-gray-700,.fone-liff .text-gray-700{color:${FONE.textSub}!important;}
.fone-theme .text-gray-600,.fone-liff .text-gray-600{color:${FONE.textMuted}!important;}
.fone-theme .text-gray-500,.fone-liff .text-gray-500{color:${FONE.textMuted}!important;}
.fone-theme .text-gray-400,.fone-liff .text-gray-400{color:#666666!important;}
.fone-theme .shadow-sm,.fone-liff .shadow-sm{box-shadow:0 1px 2px rgba(201,168,76,0.08)!important;}
.fone-theme .shadow-2xl,.fone-liff .shadow-2xl{box-shadow:0 25px 50px rgba(0,0,0,0.9)!important;}
`.trim();
