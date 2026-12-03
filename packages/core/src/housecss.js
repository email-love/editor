// Verbatim from the Email Love plugin (main, 1.2.9) via a real export, plus the plugin's
// dark-mode fix (see COLOR_SCHEME_RAW below). Do not reformat.
// Templated parts use ${…}; everything else is byte-for-byte.
export const GLOBAL_CSS = ".b{margin:auto;border-top:none;border-right:none;border-bottom:none;border-left:none;}.ll{display:block !important;}.dl{display:none !important;}.dh{display:none !important;mso-hide:all !important;}.dh table,.dh tbody,.dh tr,.dh td,.dh div,.dh p,.dh a,.dh span,.dh img{mso-hide:all !important;}td.dh-outlook,td.mh-outlook{mso-hide:all !important;width:0 !important;max-height:0 !important;overflow:hidden !important;font-size:0 !important;line-height:0 !important;}.r>tbody>tr>td>div{max-width:100% !important;}.mj-g{text-align:center !important;width:fit-content !important;max-width:100% !important;}.left{text-align:left !important;}.right{text-align:right !important;}.nf td{width:100% !important;}.nc .nf img,.gc .nf img,.mj-h .nf img,.if img{max-width:100% !important;height:auto !important;}ul,ol{margin-top:0px !important;margin-bottom:0px !important;padding-left:25px !important;}.mj-t div{height:auto !important;} "
export const OUTLINE_RAW = "<style type=\"text/css\">@media only screen and (min-width: 320px){body::-webkit-scrollbar{display:none !important;}p, a{margin:0 !important;}.mj-t>div>div>table>tbody>tr>td{padding:0 !important;}.mj-t div.component-wrapper>table>tbody>tr>td{padding:0 !important;}}</style>"
export const ROOT_RAW = "<style type=\"text/css\">:root{color-scheme:light;supported-color-schemes:light;}</style>"
export const mobileRules = (bodyMobilePadding) => `.dh{display:block !important;}.mh{display:none !important;mso-hide:all !important;}.mj-menu-checkbox[type="checkbox"] ~ .mj-inline-links > a.mh{display:none !important;mso-hide:all !important;}.mj-di>p{width:100% !important;}.mj-tb>table>tbody>tr>td{overflow:auto !important;}.mj-tb table{table-layout:auto !important;}.mj-tb>table>tbody>tr>td img{width:100%;height:auto;}.mh table,.mh tbody,.mh tr,.mh td,.mh div,.mh p,.mh a,.mh span,.mh img{mso-hide:all !important;}.mj-g{width:100% !important;max-width:100% !important;}.gc .nf img{max-width:100% !important;height:auto !important;}.mj-b-full>table,.mj-b-full p,.mj-b-full a{width:100% !important;padding-left:initial !important;padding-right:initial !important;}.mj-h>table>tbody>tr>td{height:auto !important;}div.b{padding:${bodyMobilePadding} !important;}`
export const darkRules = (d) => `:root{color-scheme:dark;supported-color-schemes:dark light;}.ll{display:none !important;}.dl{display:block !important;}.b{background-color:${d.page} !important;}.mj-w,.mj-w>table,.mj-w>div>table,.mj-w>div>div>table,.mj-w>div>div>div>table,.mj-w .f>table>tbody>tr>td,.mj-w .f>tbody>tr>td,.mj-w .mj-h>table>tbody>tr>td,.mj-w .f .mj-t,.mj-w .f .mj-b{background-color:${d.container} !important;}.mj-w .f>table>tbody>tr>td,.mj-w .f>tbody>tr>td,.mj-w .mj-h>table>tbody>tr>td,.mj-w .f .mj-t,.mj-w .f .mj-b,.mj-s,.mj-s>table,.mj-di,.mj-tb>table>tbody>tr>td{background-color:transparent !important;}.mj-w .text,.mj-w .text>div,.mj-w .mj-t p, .dt .mj-nav-li{color:${d.text} !important;}.mj-w .link,.mj-w .link>div{color:${d.link} !important;}.mj-di>p, .mj-tb-col{border-color:white !important;}${isDefaultDarkButtonPair(d.buttonBg, d.buttonText) ? '' : darkButtonRules(d)}`
export const darkButtonRules = (d) => `.mj-b>table>tbody>tr>td>p, .mj-b>table>tbody>tr>td>a, .mj-b>table>tbody>tr>td{background-color:${d.buttonBg} !important;}.mj-b>table>tbody>tr>td>p, .mj-b>table>tbody>tr>td>a{color:${d.buttonText} !important;}`

// Builder applies the plugin's Mac Mail dark-mode fix (email-love/Figma-plugin#24, still open
// in the plugin) ahead of the plugin:
// - every email declares light and dark support in <head>, so Apple Mail doesn't run its own
//   dark conversion (which turns white labels on dark buttons black) when an ESP strips the
//   :root color-scheme rule;
// - the default dark-mode button pair (white button, black label) is not emitted: Apple Mail
//   on macOS Tahoe doesn't paint the white background but does apply the black label. A pair
//   the design system chose is emitted as before.
export const COLOR_SCHEME_RAW = '<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">'
export const isDefaultDarkButtonPair = (bg, text) => {
  const norm = (v) => String(v || '').trim().toLowerCase()
  return (norm(bg) === '' || norm(bg) === '#ffffff') && (norm(text) === '' || norm(text) === '#000000')
}
