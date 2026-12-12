/** Banks and e-wallets a payment QR can be for. Mirrors server/core/qrCodes.js. */
export const QR_PROVIDERS = [
  'GCash',
  'Maya',
  'BPI',
  'BDO',
  'UnionBank',
  'Metrobank',
  'Landbank',
  'Security Bank',
  'RCBC',
  'China Bank',
  'PNB',
  'GoTyme',
  'SeaBank',
  'ShopeePay',
  'GrabPay',
  'QR Ph',
  'Other'
] as const

export const MAX_QR_CODES = 8

/** Where to find the shop's QR in each app, for the settings hint */
export const QR_HELP: Partial<Record<string, string>> = {
  GCash: 'In GCash open Receive → QR code and save it.',
  Maya: 'In Maya open Receive money and save your QR.',
  BPI: 'In the BPI app open Receive money → QR code.',
  BDO: 'In BDO Online open Pay → Receive via QR.'
}
