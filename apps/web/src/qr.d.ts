export declare const QR: {
  encode(text: string): {size: number; isDark(x: number, y: number): boolean};
  toSvg(text: string, opts?: {border?: number; size?: number; dark?: string; light?: string}): string;
};
