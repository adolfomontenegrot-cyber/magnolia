// Genera los íconos de la app desde el símbolo de ALBAR: swift scripts/make-icons.swift
import AppKit
let symbol = NSImage(contentsOfFile: "public/brand/symbol-dark.png")!
func icon(_ size: Int, _ pad: Double, _ out: String) {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  NSColor(red: 0xE8/255, green: 0xE2/255, blue: 0xD8/255, alpha: 1).setFill()
  NSRect(x: 0, y: 0, width: size, height: size).fill()
  let w = Double(size) * (1 - 2 * pad), h = w * symbol.size.height / symbol.size.width
  symbol.draw(in: NSRect(x: (Double(size) - w) / 2, y: (Double(size) - h) / 2, width: w, height: h))
  NSGraphicsContext.restoreGraphicsState()
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out))
}
icon(192, 0.18, "public/icons/icon-192.png")
icon(512, 0.18, "public/icons/icon-512.png")
icon(512, 0.28, "public/icons/maskable-512.png")
icon(180, 0.16, "app/apple-icon.png")
