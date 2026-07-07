import { Jimp } from 'jimp';
import * as fs from 'fs';

async function generateIcon(size, outputPath) {
  // Create an empty Jimp image
  // Background: Solid Toyota Red (#E60012)
  const image = new Jimp({ width: size, height: size, color: 0xe60012ff });

  const cx = size / 2;
  const cy = size / 2 - size * 0.05; // slightly shifted up
  const R = size * 0.38;

  // Monogram positioning
  const TY = size * 0.76;
  const H_let = size * 0.12;
  const W_let = size * 0.08;
  const Gap = size * 0.04;
  const t_let = Math.max(2, Math.round(size * 0.015)); // thickness of letters

  const totalTextWidth = 3 * W_let + 2 * Gap;
  const TX_start = size / 2 - totalTextWidth / 2;

  const L1_x = TX_start;
  const L2_x = TX_start + W_let + Gap;
  const L3_x = TX_start + 2 * W_let + 2 * Gap;

  // Traverse every pixel and apply 4x4 Supersample Antialiasing (SSAA)
  const data = image.bitmap.data;

  for (let Y = 0; Y < size; Y++) {
    for (let X = 0; X < size; X++) {
      let activeSubpixels = 0;
      const subpixelSteps = [-0.375, -0.125, 0.125, 0.375];

      for (const dy of subpixelSteps) {
        for (const dx of subpixelSteps) {
          const px = X + dx;
          const py = Y + dy;

          // Check Toyota Logo Emblem
          let insideLogo = false;

          // Outer Ellipse
          const r_outer_a = R * 0.82;
          const r_outer_b = R * 0.58;
          const valOuter = Math.pow(px - cx, 2) / Math.pow(r_outer_a, 2) + Math.pow(py - cy, 2) / Math.pow(r_outer_b, 2);

          const r_outer_cut_a = R * 0.70;
          const r_outer_cut_b = R * 0.46;
          const valOuterCut = Math.pow(px - cx, 2) / Math.pow(r_outer_cut_a, 2) + Math.pow(py - cy, 2) / Math.pow(r_outer_cut_b, 2);

          if (valOuter <= 1.0 && valOuterCut > 1.0) {
            insideLogo = true;
          }

          // Vertical Ellipse
          const r_vert_a = R * 0.22;
          const r_vert_b = R * 0.50;
          const valVert = Math.pow(px - cx, 2) / Math.pow(r_vert_a, 2) + Math.pow(py - cy, 2) / Math.pow(r_vert_b, 2);

          const r_vert_cut_a = R * 0.10;
          const r_vert_cut_b = R * 0.38;
          const valVertCut = Math.pow(px - cx, 2) / Math.pow(r_vert_cut_a, 2) + Math.pow(py - cy, 2) / Math.pow(r_vert_cut_b, 2);

          if (valVert <= 1.0 && valVertCut > 1.0) {
            insideLogo = true;
          }

          // Horizontal Ellipse
          const r_horiz_a = R * 0.70;
          const r_horiz_b = R * 0.22;
          const valHoriz = Math.pow(px - cx, 2) / Math.pow(r_horiz_a, 2) + Math.pow(py - cy, 2) / Math.pow(r_horiz_b, 2);

          const r_horiz_cut_a = R * 0.58;
          const r_horiz_cut_b = R * 0.10;
          const valHorizCut = Math.pow(px - cx, 2) / Math.pow(r_horiz_cut_a, 2) + Math.pow(py - cy, 2) / Math.pow(r_horiz_cut_b, 2);

          if (valHoriz <= 1.0 && valHorizCut > 1.0) {
            insideLogo = true;
          }

          // Check Letters
          let insideText = false;

          // "T" Drawing
          const t_top_bar = (py >= TY && py <= TY + t_let && px >= L1_x && px <= L1_x + W_let);
          const t_stem = (px >= L1_x + W_let/2 - t_let/2 && px <= L1_x + W_let/2 + t_let/2 && py >= TY && py <= TY + H_let);
          if (t_top_bar || t_stem) {
            insideText = true;
          }

          // "H" Drawing
          const h_left = (px >= L2_x && px <= L2_x + t_let && py >= TY && py <= TY + H_let);
          const h_right = (px >= L2_x + W_let - t_let && px <= L2_x + W_let && py >= TY && py <= TY + H_let);
          const h_mid = (py >= TY + H_let/2 - t_let/2 && py <= TY + H_let/2 + t_let/2 && px >= L2_x && px <= L2_x + W_let);
          if (h_left || h_right || h_mid) {
            insideText = true;
          }

          // "D" Drawing
          const d_left = (px >= L3_x && px <= L3_x + t_let && py >= TY && py <= TY + H_let);
          // right semi-ellipse arc
          const d_cx = L3_x + t_let;
          const d_cy = TY + H_let / 2;
          const d_ra = W_let - t_let;
          const d_rb = H_let / 2;
          if (px >= d_cx) {
            const valD = Math.pow(px - d_cx, 2) / Math.pow(d_ra, 2) + Math.pow(py - d_cy, 2) / Math.pow(d_rb, 2);
            const valD_inner = Math.pow(px - d_cx, 2) / Math.pow(d_ra - t_let, 2) + Math.pow(py - d_cy, 2) / Math.pow(d_rb - t_let, 2);
            if (valD <= 1.0 && valD_inner > 1.0) {
              insideText = true;
            }
          }

          if (insideLogo || insideText) {
            activeSubpixels++;
          }
        }
      }

      // Coverage ratio: 0 to 1
      const coverage = activeSubpixels / 16;
      if (coverage > 0) {
        const offset = (Y * size + X) * 4;
        // Background blends with white logo (255, 255, 255)
        const bgR = 230; // #E60012
        const bgG = 0;
        const bgB = 18;

        data[offset] = Math.round(bgR + (255 - bgR) * coverage);
        data[offset + 1] = Math.round(bgG + (255 - bgG) * coverage);
        data[offset + 2] = Math.round(bgB + (255 - bgB) * coverage);
        data[offset + 3] = 255;
      }
    }
  }

  await image.write(outputPath);
  console.log(`Generated and wrote ${size}x${size} icon to ${outputPath}`);
}

async function main() {
  try {
    await generateIcon(192, 'public/icon-192.png');
    await generateIcon(512, 'public/icon-512.png');
    console.log("All icons generated perfectly!");
  } catch (error) {
    console.error("Error generating icons:", error);
    process.exit(1);
  }
}

main();
