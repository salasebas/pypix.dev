/**
 * Shared utilities for chart watermarks and legends in SVG/PNG exports
 */

interface WatermarkColors {
  fg: string
  bg: string
  fgSubtle: string
}

/**
 * Build and return legend as SVG for export
 * Legend items are displayed in a column, at the top left of the chart.
 */
export function drawSvgPrintLegend(svg: Record<string, any>, colors: WatermarkColors) {
  const data = Array.isArray(svg?.data) ? svg.data : []
  if (!data.length) return ''

  const seriesNames: string[] = []

  data.forEach((serie, index) => {
    seriesNames.push(`
      <rect
        x="${svg.drawingArea.left + 12}"
        y="${svg.drawingArea.top + 24 * index - 7}"
        width="12"
        height="12"
        fill="${serie.color}"
        rx="3"
      />
      <text
        text-anchor="start"
        dominant-baseline="middle"
        x="${svg.drawingArea.left + 32}"
        y="${svg.drawingArea.top + 24 * index}"
        font-size="16"
        fill="${colors.fg}"
        stroke="${colors.bg}"
        stroke-width="1"
        paint-order="stroke fill"
      >
        ${serie.name}
      </text>
  `)
  })

  return seriesNames.join('')
}

function generateWatermarkLogo({
  x,
  y,
  width,
  height,
  fill,
}: {
  x: number
  y: number
  width: number
  height: number
  fill: string
}) {
  return `
    <svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="0 0 602 170" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g transform="translate(0 14.602)" fill="${fill}">
        <path d="m0.93476 97.205h24.081v23.693h-24.081z"/>
        <path d="m103.12-9.2307-3.6211 10.246-46.309 131-3.6211 10.246h15.537l3.6211-10.246 11.717-33.148 38.211-108.1z"/>
        <path transform="matrix(1.0437 0 0 1.1 1.7007 -17.7)" d="M167.600 151.500L167.600 35.900L180.860 35.900L181.030 49.670Q185.110 42.020 192.250 37.940Q199.390 33.860 208.740 33.860L208.740 33.860Q221.660 33.860 230.415 40.235Q239.170 46.610 243.420 57.320Q247.670 68.030 247.670 80.950L247.670 80.950Q247.670 93.870 243.420 104.580Q239.170 115.290 230.415 121.665Q221.660 128.040 208.740 128.040L208.740 128.040Q199.900 128.040 192.675 124.300Q185.450 120.560 181.880 114.100L181.880 114.100L181.880 151.500L167.600 151.500ZM207.380 114.440Q219.110 114.440 225.910 105.600Q232.710 96.760 232.710 80.950L232.710 80.950Q232.710 65.140 225.910 56.300Q219.110 47.460 207.380 47.460L207.380 47.460Q195.480 47.460 188.680 56.045Q181.880 64.630 181.880 80.950L181.880 80.950Q181.880 97.270 188.595 105.855Q195.310 114.440 207.380 114.440L207.380 114.440ZM268.920 151.500L268.920 138.920L279.290 138.920Q283.880 138.920 286.175 137.475Q288.470 136.030 289.830 132.800L289.830 132.800L293.060 124.300L288.130 124.300L255.150 35.900L270.790 35.900L297.650 111.040L323.320 35.900L338.960 35.900L302.410 137.390Q299.860 144.700 294.760 148.100Q289.660 151.500 280.650 151.500L280.650 151.500L268.920 151.500ZM356.300 151.500L356.300 35.900L369.560 35.900L369.730 49.670Q373.810 42.020 380.950 37.940Q388.090 33.860 397.440 33.860L397.440 33.860Q410.360 33.860 419.115 40.235Q427.870 46.610 432.120 57.320Q436.370 68.030 436.370 80.950L436.370 80.950Q436.370 93.870 432.120 104.580Q427.870 115.290 419.115 121.665Q410.360 128.040 397.440 128.040L397.440 128.040Q388.600 128.040 381.375 124.300Q374.150 120.560 370.580 114.100L370.580 114.100L370.580 151.500L356.300 151.500ZM396.080 114.440Q407.810 114.440 414.610 105.600Q421.410 96.760 421.410 80.950L421.410 80.950Q421.410 65.140 414.610 56.300Q407.810 47.460 396.080 47.460L396.080 47.460Q384.180 47.460 377.380 56.045Q370.580 64.630 370.580 80.950L370.580 80.950Q370.580 97.270 377.295 105.855Q384.010 114.440 396.080 114.440L396.080 114.440ZM454.560 126L454.560 35.900L468.840 35.900L468.840 126L454.560 126ZM454.220 21.790L454.220 5.130L469.180 5.130L469.180 21.790L454.220 21.790ZM490.430 126L523.580 79.760L492.130 35.900L508.790 35.900L532.420 69.900L555.370 35.900L572.370 35.900L541.260 80.100L573.900 126L557.240 126L532.420 89.620L507.430 126L490.430 126Z"/>
      </g>
    </svg>
  `
}

/**
 * Build and return npmx svg logo and tagline, to be injected during PNG & SVG exports
 * for VueUiXy instances
 */
export function drawNpmxLogoAndTaglineWatermark({
  svg,
  colors,
  translateFn,
  positioning = 'bottom',
  sizeRatioLogo = 1,
  sizeRatioTagline = 1,
  offsetYTagline = -6,
  offsetYLogo = 0,
}: {
  svg: Record<string, any>
  colors: WatermarkColors
  translateFn: (key: string) => string
  positioning?: 'bottom' | 'belowDrawingArea'
  sizeRatioLogo?: number
  sizeRatioTagline?: number
  offsetYTagline?: number
  offsetYLogo?: number
}) {
  if (!svg?.drawingArea) return ''
  const npmxLogoWidthToHeight = 2.64 * sizeRatioLogo
  const npmxLogoWidth = 100 * sizeRatioLogo
  const npmxLogoHeight = npmxLogoWidth / npmxLogoWidthToHeight

  // Position watermark based on the positioning strategy
  const watermarkY =
    positioning === 'belowDrawingArea'
      ? svg.drawingArea.top + svg.drawingArea.height + 58
      : svg.height - npmxLogoHeight

  const taglineY =
    positioning === 'belowDrawingArea'
      ? watermarkY + offsetYTagline
      : svg.height - npmxLogoHeight + offsetYTagline

  // Center the watermark horizontally relative to the full SVG width
  const watermarkX = svg.width / 2 - npmxLogoWidth / 2

  return `
    ${generateWatermarkLogo({ x: watermarkX, y: watermarkY + offsetYLogo, width: npmxLogoWidth, height: npmxLogoHeight, fill: colors.fg })}
    <text
      fill="${colors.fgSubtle}"
      x="${svg.width / 2}"
      y="${taglineY}"
      font-size="${12 * sizeRatioTagline}"
      text-anchor="middle"
    >
      ${translateFn('tagline')}
    </text>
  `
}

/**
 * Build and return npmx svg logo and tagline, to be injected during PNG & SVG exports
 * for VueUiHorizontalBar instances
 */
export function drawSmallNpmxLogoAndTaglineWatermark({
  svg,
  colors,
  translateFn,
  logoWidth = 36,
  taglineFontSize = 8,
  offsetYTagline = 0,
  offsetXTagline = 0,
  offsetYLogo = 0,
}: {
  svg: Record<string, any>
  colors: WatermarkColors
  translateFn: (key: string) => string
  logoWidth?: number
  taglineFontSize?: number
  offsetYTagline?: number
  offsetXTagline?: number
  offsetYLogo?: number
}) {
  if (!svg.height) return

  const npmxLogoWidthToHeight = 2.64
  const npmxLogoHeight = logoWidth / npmxLogoWidthToHeight
  const offsetX = 6
  const watermarkY = svg.height - npmxLogoHeight + offsetYLogo
  const taglineY = svg.height - 3

  return `
    ${generateWatermarkLogo({ x: offsetX, y: watermarkY, width: logoWidth, height: npmxLogoHeight, fill: colors.fg })}
    <text
      fill="${colors.fgSubtle}"
      x="${logoWidth + offsetX * 2 + offsetXTagline}"
      y="${taglineY + offsetYTagline}"
      font-size="${taglineFontSize}"
      text-anchor="start"
    >
      ${translateFn('tagline')}
    </text>
  `
}
