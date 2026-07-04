/**
 * screenshot-window — capture the gta_sa.exe window as a JPEG and return it
 * as an MCP image content block.
 *
 * Implementation: on Windows the server shells out to PowerShell + a small
 * C# P/Invoke snippet that finds the GTA window, brings it to the front, and
 * BitBlts its client area into a JPEG. The JPEG is downscaled to fit within
 * the requested max dimension.
 *
 * On non-Windows hosts the tool returns an error (the connector can't take
 * screenshots from inside Lua — only the host OS can).
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { execFile } from "node:child_process";
import { platform } from "node:os";
import { writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { toolTextResponse, type ToolRegister } from "../factory.js";

const POWERSHELL_SCRIPT = `
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win32 {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT lpPoint);
  [DllImport("user32.dll")] public static extern IntPtr FindWindowA(string lpClassName, string lpWindowName);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
}
"@
$h = [Win32]::FindWindowA($null, "GTA:SA:MP")
if ($h -eq [IntPtr]::Zero) { $h = [Win32]::FindWindowA($null, "GTA: San Andreas") }
if ($h -eq [IntPtr]::Zero) { Write-Error "no GTA window"; exit 1 }
[Win32]::ShowWindow($h, 9) | Out-Null
[Win32]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 100
$rect = New-Object Win32+RECT
[Win32]::GetClientRect($h, [ref]$rect) | Out-Null
$pt = New-Object Win32+POINT
[Win32]::ClientToScreen($h, [ref]$pt) | Out-Null
$w = $rect.Right - $rect.Left
$ht = $rect.Bottom - $rect.Top
$bmp = New-Object System.Drawing.Bitmap($w, $ht)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($pt.X, $pt.Y, 0, 0, (New-Object System.Drawing.Size($w, $ht)))
$maxDim = [int]$args[0]
if ($maxDim -gt 0 -and ($w -gt $maxDim -or $ht -gt $maxDim)) {
  $scale = [Math]::Min($maxDim / $w, $maxDim / $ht)
  $nw = [int]($w * $scale)
  $nh = [int]($ht * $scale)
  $bmp2 = New-Object System.Drawing.Bitmap($nw, $nh)
  $g2 = [System.Drawing.Graphics]::FromImage($bmp2)
  $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g2.DrawImage($bmp, 0, 0, $nw, $nh)
  $bmp.Dispose(); $g.Dispose()
  $bmp = $bmp2; $g = $g2
}
$jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$params = New-Object System.Drawing.Imaging.EncoderParameters(1)
$params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, 75L)
$bmp.Save($args[1], $jpegCodec, $params)
$g.Dispose(); $bmp.Dispose()
`;

export const register: ToolRegister = (server) => {
  server.tool(
    "screenshot-window",
    "Capture the gta_sa.exe window as a JPEG image and return it. Useful when the model needs to see the current game state: dialog content, chat, HUD, map position, 3D world. Runs on Windows only (uses PowerShell + user32 BitBlt). maxDim: longest side in pixels after downscale (0 = no downscale, default 1024).",
    {
      maxDim: z.number().int().min(0).max(4096).default(1024),
    },
    async (args) => {
      if (platform() !== "win32") {
        return toolTextResponse(
          `screenshot-window: only supported on Windows (current platform: ${platform()}).`,
        );
      }
      const tmpDir = await mkdtemp(join(tmpdir(), "samp-mcp-shot-"));
      const outPath = join(tmpDir, "shot.jpg");
      const psPath = join(tmpDir, "shot.ps1");
      await writeFile(psPath, POWERSHELL_SCRIPT, "utf8");

      return new Promise((resolve) => {
        execFile(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy", "Bypass",
            "-File", psPath,
            "-Verb", "RunAs",
            "--", String(args.maxDim), outPath,
          ],
          { timeout: 10_000, windowsHide: true },
          async (err, _stdout, stderr) => {
            if (err) {
              resolve(
                toolTextResponse(
                  `screenshot-window: capture failed: ${err.message}\n${stderr}`,
                ),
              );
              return;
            }
            try {
              const buf = await readFile(outPath);
              resolve({
                content: [
                  {
                    type: "image",
                    data: buf.toString("base64"),
                    mimeType: "image/jpeg",
                  },
                ],
              });
            } catch (e) {
              resolve(
                toolTextResponse(
                  `screenshot-window: read failed: ${(e as Error).message}`,
                ),
              );
            }
          },
        );
      });
    },
  );
};
