const STATION_SEGMENT_LENGTH = 100;
const MAX_BISECTION_ITERATIONS = 100;

export function parseStation(value) {
  const station = value.trim().replaceAll(",", "");
  const stationMatch = station.match(/^(\d+)\+(\d+(?:\.\d+)?)$/);

  if (stationMatch) {
    const major = Number(stationMatch[1]);
    const minor = Number(stationMatch[2]);
    if (minor >= STATION_SEGMENT_LENGTH) {
      throw new Error("The feet portion of a station must be less than 100.");
    }
    return major * STATION_SEGMENT_LENGTH + minor;
  }

  if (/^\d+(?:\.\d+)?$/.test(station)) {
    return Number(station);
  }

  throw new Error("Enter a station such as 12+34.56 or a decimal distance in feet.");
}

export function formatStation(feet) {
  const roundedFeet = Math.round(feet * 100) / 100;
  const major = Math.floor(roundedFeet / STATION_SEGMENT_LENGTH);
  let minor = (roundedFeet - major * STATION_SEGMENT_LENGTH).toFixed(2);

  if (Number(minor) >= STATION_SEGMENT_LENGTH) {
    return `${String(major + 1).padStart(2, "0")}+00.00`;
  }

  minor = minor.padStart(5, "0");
  return `${String(major).padStart(2, "0")}+${minor}`;
}

function lengthRatio(angleRadians) {
  if (angleRadians === 0) {
    return 2;
  }
  return angleRadians / Math.tan(angleRadians / 2);
}

function solveCentralAngle(lengthToTangentRatio) {
  let low = 0;
  let high = Math.PI;

  for (let iteration = 0; iteration < MAX_BISECTION_ITERATIONS; iteration += 1) {
    const midpoint = (low + high) / 2;
    if (lengthRatio(midpoint) > lengthToTangentRatio) {
      low = midpoint;
    } else {
      high = midpoint;
    }
  }

  return (low + high) / 2;
}

function positiveNumber(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    throw new Error(`${label} must be a positive number.`);
  }
  return number;
}

function optionalPositiveNumber(value, label) {
  return value.trim() === "" ? null : positiveNumber(value, label);
}

function approximatelyEqual(first, second, absoluteTolerance = 0.01) {
  return Math.abs(first - second) <= Math.max(absoluteTolerance, Math.max(Math.abs(first), Math.abs(second)) * 1e-6);
}

function deriveGeometry({
  pcStation = "",
  piStation = "",
  ptStation = "",
  length,
  tangent,
  centralAngleDegrees,
  radius,
}) {
  const stations = {
    pc: pcStation.trim() === "" ? null : parseStation(pcStation),
    pi: piStation.trim() === "" ? null : parseStation(piStation),
    pt: ptStation.trim() === "" ? null : parseStation(ptStation),
  };
  if (Object.values(stations).every((station) => station === null)) {
    throw new Error("Enter at least one of the PC, PI, or PT stations.");
  }

  const known = {};
  const addKnown = (key, value) => {
    const tolerance = key === "angle" ? 1e-6 : 0.01;
    if (known[key] !== undefined && !approximatelyEqual(known[key], value, tolerance)) {
      throw new Error("The entered geometry values are inconsistent.");
    }
    known[key] = value;
  };

  const inputLength = optionalPositiveNumber(length, "Curve length");
  const inputTangent = optionalPositiveNumber(tangent, "Tangent length");
  const inputAngle = optionalPositiveNumber(centralAngleDegrees, "Central angle");
  const inputRadius = optionalPositiveNumber(radius, "Radius");

  if (stations.pc !== null && stations.pi !== null && stations.pi <= stations.pc) {
    throw new Error("PI station must be greater than PC station to calculate a positive tangent.");
  }
  if (stations.pc !== null && stations.pt !== null && stations.pt <= stations.pc) {
    throw new Error("PT station must be greater than PC station to calculate a positive curve length.");
  }

  if (inputAngle !== null) {
    if (inputAngle >= 180) {
      throw new Error("Central angle must be less than 180 degrees.");
    }
    addKnown("angle", inputAngle * (Math.PI / 180));
  }
  if (inputLength !== null) addKnown("length", inputLength);
  if (inputTangent !== null) addKnown("tangent", inputTangent);
  if (inputRadius !== null) addKnown("radius", inputRadius);

  let stationDifference = null;
  if (stations.pc !== null && stations.pi !== null) {
    addKnown("tangent", stations.pi - stations.pc);
  }
  if (stations.pc !== null && stations.pt !== null) {
    addKnown("length", stations.pt - stations.pc);
  }
  if (stations.pi !== null && stations.pt !== null) {
    stationDifference = stations.pi - stations.pt;
    if (known.length !== undefined && known.tangent === undefined) {
      addKnown("tangent", known.length + stationDifference);
    } else if (known.tangent !== undefined && known.length === undefined) {
      addKnown("length", known.tangent - stationDifference);
    }
  }

  if (stationDifference !== null && known.angle !== undefined && known.radius === undefined) {
    const scaleFactor = Math.tan(known.angle / 2) - known.angle;
    if (Math.abs(scaleFactor) < Number.EPSILON) {
      throw new Error("These inputs do not determine a unique curve radius.");
    }
    addKnown("radius", positiveNumber(stationDifference / scaleFactor, "Radius"));
  }

  const keys = Object.keys(known);
  let geometry = null;
  let geometryBasis = null;
  for (let first = 0; first < keys.length && geometry === null; first += 1) {
    for (let second = first + 1; second < keys.length && geometry === null; second += 1) {
      const candidate = deriveFromPair(keys[first], known[keys[first]], keys[second], known[keys[second]]);
      if (candidate !== null) {
        geometry = candidate;
        geometryBasis = {
          firstKey: keys[first],
          firstValue: known[keys[first]],
          secondKey: keys[second],
          secondValue: known[keys[second]],
        };
      }
    }
  }
  if (geometry === null) {
    throw new Error("Enter two of curve length, tangent, central angle, and radius, or provide all three stations.");
  }

  for (const [key, value] of Object.entries(known)) {
    const tolerance = key === "angle" ? 1e-6 : 0.01;
    if (!approximatelyEqual(geometry[key], value, tolerance)) {
      throw new Error("The entered geometry values are inconsistent.");
    }
  }

  let pc = stations.pc;
  let pi = stations.pi;
  let pt = stations.pt;
  if (pc !== null) {
    pi ??= pc + geometry.tangent;
    pt ??= pc + geometry.length;
  } else if (pi !== null) {
    pc = pi - geometry.tangent;
    pt ??= pc + geometry.length;
  } else {
    pc = pt - geometry.length;
    pi = pc + geometry.tangent;
  }

  if (pc < 0 || pi < 0 || pt < 0) {
    throw new Error("These inputs produce a negative station.");
  }
  if (
    (stations.pc !== null && !approximatelyEqual(pc, stations.pc))
    || (stations.pi !== null && !approximatelyEqual(pi, stations.pi))
    || (stations.pt !== null && !approximatelyEqual(pt, stations.pt))
  ) {
    throw new Error("The entered stations are inconsistent with the curve geometry.");
  }

  return { ...geometry, pc, pi, pt, geometryBasis };
}

function deriveFromPair(firstKey, firstValue, secondKey, secondValue) {
  const values = { [firstKey]: firstValue, [secondKey]: secondValue };
  let angle;
  let curveRadius;

  if (values.length !== undefined && values.tangent !== undefined) {
    const ratio = values.length / values.tangent;
    if (ratio >= 2) {
      throw new Error("These inputs do not define a finite simple circular curve: L must be less than 2T.");
    }
    angle = solveCentralAngle(ratio);
    curveRadius = values.tangent / Math.tan(angle / 2);
  } else if (values.length !== undefined && values.angle !== undefined) {
    angle = values.angle;
    curveRadius = values.length / angle;
  } else if (values.length !== undefined && values.radius !== undefined) {
    curveRadius = values.radius;
    angle = values.length / curveRadius;
  } else if (values.tangent !== undefined && values.angle !== undefined) {
    angle = values.angle;
    curveRadius = values.tangent / Math.tan(angle / 2);
  } else if (values.tangent !== undefined && values.radius !== undefined) {
    curveRadius = values.radius;
    angle = 2 * Math.atan(values.tangent / curveRadius);
  } else if (values.angle !== undefined && values.radius !== undefined) {
    angle = values.angle;
    curveRadius = values.radius;
  } else {
    return null;
  }

  if (!Number.isFinite(angle) || angle <= 0 || angle >= Math.PI) {
    throw new Error("These inputs do not define a finite simple circular curve: the central angle must be between 0 and 180 degrees.");
  }
  const curveLength = curveRadius * angle;
  const curveTangent = curveRadius * Math.tan(angle / 2);
  if (![curveRadius, curveLength, curveTangent].every((value) => Number.isFinite(value) && value > 0)) {
    throw new Error("These inputs do not define a finite simple circular curve.");
  }
  return {
    length: curveLength,
    tangent: curveTangent,
    angle,
    radius: curveRadius,
  };
}

function formatStepNumber(value, digits = 2) {
  return value.toFixed(digits);
}

function buildCalculationSteps({
  geometryBasis,
  pc,
  pi,
  pt,
  pcStation,
  piStation,
  ptStation,
  curveLength,
  curveTangent,
  centralAngleRadians,
  curveRadius,
  speed,
  superelevationRate,
  friction,
  minimumRadius,
  middleOrdinate,
  externalDistance,
  sightDistance,
  clearance,
  requiredClearance,
}) {
  const { firstKey, firstValue, secondKey, secondValue } = geometryBasis;
  const values = { [firstKey]: firstValue, [secondKey]: secondValue };
  const has = (key) => values[key] !== undefined;
  const angleDegrees = centralAngleRadians * (180 / Math.PI);
  const angleText = formatStepNumber(angleDegrees, 4);
  const radiansText = formatStepNumber(centralAngleRadians, 6);
  let geometryStep;

  if (has("length") && has("tangent")) {
    geometryStep = `Solve L/T = Δ/tan(Δ/2): ${formatStepNumber(values.length)} / ${formatStepNumber(values.tangent)} = ${formatStepNumber(values.length / values.tangent, 6)}; solving gives Δ = ${angleText}° (${radiansText} rad), then R = T/tan(Δ/2) = ${formatStepNumber(curveRadius)} ft.`;
  } else if (has("length") && has("angle")) {
    geometryStep = `Convert Δ = ${formatStepNumber(values.angle * (180 / Math.PI), 4)}° × π/180 = ${formatStepNumber(values.angle, 6)} rad; R = L/Δ = ${formatStepNumber(values.length)} / ${formatStepNumber(values.angle, 6)} = ${formatStepNumber(curveRadius)} ft.`;
  } else if (has("length") && has("radius")) {
    geometryStep = `Δ = L/R = ${formatStepNumber(values.length)} / ${formatStepNumber(values.radius)} = ${formatStepNumber(centralAngleRadians, 6)} rad (${angleText}°).`;
  } else if (has("tangent") && has("angle")) {
    geometryStep = `Convert Δ = ${formatStepNumber(values.angle * (180 / Math.PI), 4)}° × π/180 = ${formatStepNumber(values.angle, 6)} rad; R = T/tan(Δ/2) = ${formatStepNumber(values.tangent)} / tan(${formatStepNumber(values.angle / 2, 6)}) = ${formatStepNumber(curveRadius)} ft.`;
  } else if (has("tangent") && has("radius")) {
    geometryStep = `Δ = 2 atan(T/R) = 2 atan(${formatStepNumber(values.tangent)} / ${formatStepNumber(values.radius)}) = ${formatStepNumber(centralAngleRadians, 6)} rad (${angleText}°).`;
  } else {
    geometryStep = `Convert Δ = ${formatStepNumber(values.angle * (180 / Math.PI), 4)}° × π/180 = ${formatStepNumber(values.angle, 6)} rad; use R = ${formatStepNumber(values.radius)} ft.`;
  }

  const stationBase = pcStation.trim() !== ""
    ? `PC = ${formatStation(pc)}`
    : piStation.trim() !== ""
      ? `PI = ${formatStation(pi)}`
      : `PT = ${formatStation(pt)}`;
  let stationStep;
  if (pcStation.trim() !== "") {
    stationStep = `Stationing: from ${stationBase}, PI = PC + T = ${formatStepNumber(pc)} + ${formatStepNumber(curveTangent)} = ${formatStepNumber(pi)} ft and PT = PC + L = ${formatStepNumber(pc)} + ${formatStepNumber(curveLength)} = ${formatStepNumber(pt)} ft.`;
  } else if (piStation.trim() !== "") {
    stationStep = `Stationing: from ${stationBase}, PC = PI − T = ${formatStepNumber(pi)} − ${formatStepNumber(curveTangent)} = ${formatStepNumber(pc)} ft and PT = PC + L = ${formatStepNumber(pc)} + ${formatStepNumber(curveLength)} = ${formatStepNumber(pt)} ft.`;
  } else {
    stationStep = `Stationing: from ${stationBase}, PC = PT − L = ${formatStepNumber(pt)} − ${formatStepNumber(curveLength)} = ${formatStepNumber(pc)} ft and PI = PC + T = ${formatStepNumber(pc)} + ${formatStepNumber(curveTangent)} = ${formatStepNumber(pi)} ft.`;
  }
  const sightStep = sightDistance <= curveLength
    ? `Sight clearance (SSD ≤ L): R[1 − cos(S/(2R))] = ${formatStepNumber(curveRadius)}[1 − cos(${formatStepNumber(sightDistance)} / (2 × ${formatStepNumber(curveRadius)}))] = ${formatStepNumber(requiredClearance)} ft.`
    : `Sight clearance (SSD > L): M + [(S − L)/2]sin(Δ/2) = ${formatStepNumber(middleOrdinate)} + [(${formatStepNumber(sightDistance)} − ${formatStepNumber(curveLength)})/2]sin(${formatStepNumber(centralAngleRadians / 2, 6)}) = ${formatStepNumber(requiredClearance)} ft.`;

  return [
    `Geometry: ${geometryStep} Then L = RΔ = ${formatStepNumber(curveRadius)} × ${radiansText} = ${formatStepNumber(curveLength)} ft and T = R tan(Δ/2) = ${formatStepNumber(curveTangent)} ft.`,
    stationStep + ` Final stations: PC ${formatStation(pc)}, PI ${formatStation(pi)}, PT ${formatStation(pt)}.`,
    `Minimum radius: Rmin = V²/[15(e + f)] = ${formatStepNumber(speed)}²/[15(${formatStepNumber(superelevationRate, 4)} + ${formatStepNumber(friction, 4)})] = ${formatStepNumber(minimumRadius)} ft.`,
    `Curve offsets: M = R[1 − cos(Δ/2)] = ${formatStepNumber(middleOrdinate)} ft; E = R[sec(Δ/2) − 1] = ${formatStepNumber(externalDistance)} ft.`,
    sightStep + ` Available clearance = ${formatStepNumber(clearance)} ft, so the sight-distance check ${clearance >= requiredClearance ? "passes" : "fails"}. Trigonometric angles are evaluated in radians.`,
    `Radius check: ${formatStepNumber(curveRadius)} ft ${curveRadius >= minimumRadius ? "≥" : "<"} ${formatStepNumber(minimumRadius)} ft minimum, so the radius check ${curveRadius >= minimumRadius ? "passes" : "fails"}.`,
  ];
}

export function calculateCurve({
  pcStation = "",
  piStation = "",
  ptStation = "",
  length = "",
  tangent = "",
  centralAngleDegrees = "",
  radius = "",
  designSpeed,
  superelevation,
  sideFrictionFactor,
  stoppingSightDistance,
  availableClearance,
}) {
  const geometry = deriveGeometry({
    pcStation,
    piStation,
    ptStation,
    length,
    tangent,
    centralAngleDegrees,
    radius,
  });
  const {
    pc,
    pi,
    pt,
    length: curveLength,
    tangent: curveTangent,
    angle: centralAngleRadians,
    radius: curveRadius,
    geometryBasis,
  } = geometry;
  const speed = positiveNumber(designSpeed, "Design speed");
  const friction = positiveNumber(sideFrictionFactor, "Side-friction factor");
  const sightDistance = positiveNumber(stoppingSightDistance, "Stopping sight distance");
  const clearance = Number(availableClearance);
  const superelevationPercent = Number(superelevation);

  if (!Number.isFinite(superelevationPercent) || superelevationPercent < 0 || superelevationPercent > 12) {
    throw new Error("Superelevation must be between 0 and 12 percent.");
  }
  if (!Number.isFinite(clearance) || clearance < 0) {
    throw new Error("Available clearance must be zero or greater.");
  }

  const superelevationRate = superelevationPercent / 100;
  const minimumRadius = (speed ** 2) / (15 * (superelevationRate + friction));
  const middleOrdinate = curveRadius * (1 - Math.cos(centralAngleRadians / 2));
  const externalDistance = curveRadius * (1 / Math.cos(centralAngleRadians / 2) - 1);
  const requiredClearance = sightDistance <= curveLength
    ? curveRadius * (1 - Math.cos(sightDistance / (2 * curveRadius)))
    : middleOrdinate + ((sightDistance - curveLength) / 2) * Math.sin(centralAngleRadians / 2);

  const result = {
    pc,
    pi,
    pt,
    curveLength,
    tangent: curveTangent,
    centralAngleDegrees: centralAngleRadians * (180 / Math.PI),
    radius: curveRadius,
    minimumRadius,
    middleOrdinate,
    externalDistance,
    designSpeed: speed,
    superelevationPercent,
    sideFrictionFactor: friction,
    stoppingSightDistance: sightDistance,
    availableClearance: clearance,
    requiredClearance,
    radiusPasses: curveRadius >= minimumRadius,
    sightDistancePasses: clearance >= requiredClearance,
  };
  result.calculationSteps = buildCalculationSteps({
    geometryBasis,
    pc,
    pi,
    pt,
    pcStation,
    piStation,
    ptStation,
    curveLength,
    curveTangent,
    centralAngleRadians,
    curveRadius,
    speed,
    superelevationRate,
    friction,
    minimumRadius,
    middleOrdinate,
    externalDistance,
    sightDistance,
    clearance,
    requiredClearance,
  });
  return result;
}

const form = typeof document === "undefined" ? null : document.querySelector("#curve-form");

if (form) {
  const pcInput = document.querySelector("#pc");
  const piInput = document.querySelector("#pi");
  const ptInput = document.querySelector("#pt");
  const lengthInput = document.querySelector("#length");
  const tangentInput = document.querySelector("#tangent");
  const angleInput = document.querySelector("#central-angle");
  const radiusInput = document.querySelector("#radius");
  const speedInput = document.querySelector("#design-speed");
  const superelevationInput = document.querySelector("#superelevation");
  const frictionInput = document.querySelector("#side-friction");
  const sightDistanceInput = document.querySelector("#sight-distance");
  const clearanceInput = document.querySelector("#available-clearance");
  const errorMessage = document.querySelector("#error-message");
  const calculationSteps = document.querySelector("#calculation-steps");
  const calculationStepsList = document.querySelector("#calculation-steps-list");
  const ptResult = document.querySelector("#pt-result");
  const resultCaption = document.querySelector("#result-caption");
  const tangentResult = document.querySelector("#tangent-result");
  const angleResult = document.querySelector("#angle-result");
  const radiusResult = document.querySelector("#radius-result");
  const minimumRadiusResult = document.querySelector("#minimum-radius-result");
  const middleOrdinateResult = document.querySelector("#middle-ordinate-result");
  const externalResult = document.querySelector("#external-result");
  const requiredClearanceResult = document.querySelector("#required-clearance-result");
  const availableClearanceResult = document.querySelector("#available-clearance-result");
  const actualRadiusCheckValue = document.querySelector("#actual-radius-check-value");
  const minimumRadiusCheckValue = document.querySelector("#minimum-radius-check-value");
  const radiusCheck = document.querySelector("#radius-check");
  const sightCheck = document.querySelector("#sight-check");

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    errorMessage.hidden = true;
    errorMessage.textContent = "";
    calculationSteps.hidden = true;

    try {
      if (speedInput.value.trim() === "") speedInput.value = "55";
      if (frictionInput.value.trim() === "") frictionInput.value = "0.12";
      if (sightDistanceInput.value.trim() === "") sightDistanceInput.value = "495";

      const result = calculateCurve({
        pcStation: pcInput.value,
        piStation: piInput.value,
        ptStation: ptInput.value,
        length: lengthInput.value,
        tangent: tangentInput.value,
        centralAngleDegrees: angleInput.value,
        radius: radiusInput.value,
        designSpeed: speedInput.value,
        superelevation: superelevationInput.value,
        sideFrictionFactor: frictionInput.value,
        stoppingSightDistance: sightDistanceInput.value,
        availableClearance: clearanceInput.value,
      });

      ptResult.textContent = formatStation(result.pt);
      ptResult.classList.remove("placeholder");
      tangentResult.textContent = result.tangent.toFixed(2);
      angleResult.textContent = result.centralAngleDegrees.toFixed(4);
      radiusResult.textContent = result.radius.toFixed(2);
      minimumRadiusResult.textContent = result.minimumRadius.toFixed(2);
      middleOrdinateResult.textContent = result.middleOrdinate.toFixed(2);
      externalResult.textContent = result.externalDistance.toFixed(2);
      requiredClearanceResult.textContent = result.requiredClearance.toFixed(2);
      availableClearanceResult.textContent = result.availableClearance.toFixed(2);
      actualRadiusCheckValue.textContent = result.radius.toFixed(2);
      minimumRadiusCheckValue.textContent = result.minimumRadius.toFixed(2);
      radiusCheck.textContent = result.radiusPasses ? "MEETS MINIMUM" : "BELOW MINIMUM";
      radiusCheck.className = `check-status ${result.radiusPasses ? "pass" : "fail"}`;
      sightCheck.textContent = result.sightDistancePasses ? "ADEQUATE" : "INSUFFICIENT";
      sightCheck.className = `check-status ${result.sightDistancePasses ? "pass" : "fail"}`;
      resultCaption.textContent = `PC ${formatStation(result.pc)} · PI ${formatStation(result.pi)} · L ${result.curveLength.toFixed(2)} ft`;
      calculationStepsList.replaceChildren(...result.calculationSteps.map((step) => {
        const item = document.createElement("li");
        item.textContent = step;
        return item;
      }));
      calculationSteps.hidden = false;
    } catch (error) {
      errorMessage.textContent = error.message;
      errorMessage.hidden = false;
    }
  });
}
