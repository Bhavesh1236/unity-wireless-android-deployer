/**
 * Minimal, zero-dependency QR Code (Byte mode, EC Level M, Versions 1-6) SVG generator.
 * Produces a crisp data:image/svg+xml;base64,... URL suitable for strict CSP webviews.
 */
export declare function generateQrDataUrl(text: string): string;
