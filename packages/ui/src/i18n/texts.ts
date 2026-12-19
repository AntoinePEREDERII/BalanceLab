/**
 * Texts that must appear verbatim (.claude/rules/medical-and-trademark.md).
 * Never reword them here: a test compares them with the rules file.
 */
export const MEDICAL_DISCLAIMER: Readonly<Record<'en' | 'fr', string>> = {
  en: 'BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis.',
  fr: "BalanceLab n'est pas un dispositif médical. C'est un outil d'aide à l'évaluation et à la rééducation ; il ne fournit aucun diagnostic.",
};

export const TRADEMARK_NOTICE: Readonly<Record<'en' | 'fr', string>> = {
  en: 'BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.',
  fr: "BalanceLab n'est ni affilié à Nintendo, ni approuvé ou sponsorisé par Nintendo. Wii et Wii Balance Board sont des marques de Nintendo.",
};
