import test from "node:test";
import assert from "node:assert/strict";
import { calculateCurve, formatStation, parseStation } from "../app.js";

test("parses station notation and decimal feet", () => {
  assert.equal(parseStation("12+34.56"), 1234.56);
  assert.equal(parseStation("1234.56"), 1234.56);
});

test("rejects malformed stations and station remainders over 99.99 feet", () => {
  assert.throws(() => parseStation("12+100"), /less than 100/);
  assert.throws(() => parseStation("12+AB"), /Enter a station/);
});

test("formats station values with correct carry at the next station", () => {
  assert.equal(formatStation(1234.56), "12+34.56");
  assert.equal(formatStation(1299.999), "13+00.00");
});

test("calculates PT and the simple curve geometry from PC, PI, and L", () => {
  const result = calculateCurve({
    pcStation: "10+00",
    piStation: "12+50",
    length: "300",
    designSpeed: "55",
    superelevation: "6",
    sideFrictionFactor: "0.13",
    stoppingSightDistance: "100",
    availableClearance: "20",
  });

  assert.equal(result.pt, 1300);
  assert.equal(result.tangent, 250);
  assert.ok(result.centralAngleDegrees > 0);
  assert.ok(result.radius > 0);
  const angleRadians = result.centralAngleDegrees * (Math.PI / 180);
  assert.ok(Math.abs(result.radius * angleRadians - result.curveLength) < 1e-8);
  assert.ok(Math.abs(result.radius * Math.tan(angleRadians / 2) - result.tangent) < 1e-8);
  assert.ok(Math.abs(result.minimumRadius - (55 ** 2) / (15 * (0.06 + 0.13))) < 1e-8);
  assert.ok(Math.abs(result.middleOrdinate - result.radius * (1 - Math.cos(angleRadians / 2))) < 1e-8);
  assert.ok(Math.abs(result.externalDistance - result.radius * (1 / Math.cos(angleRadians / 2) - 1)) < 1e-8);
  assert.ok(Math.abs(result.requiredClearance - result.radius * (1 - Math.cos(100 / (2 * result.radius)))) < 1e-8);
  assert.equal(result.radiusPasses, false);
  assert.equal(result.sightDistancePasses, true);
  assert.equal(formatStation(result.pt), "13+00.00");
  assert.match(result.calculationSteps[0], /L\/T/);
  assert.match(result.calculationSteps[2], /Minimum radius/);
  assert.match(result.calculationSteps[4], /Sight clearance \(SSD ≤ L\)/);
});

test("calculates geometry from any two geometry values and one station reference", () => {
  const result = calculateCurve({
    pcStation: "10+00",
    piStation: "",
    ptStation: "",
    length: "300",
    tangent: "",
    centralAngleDegrees: "",
    radius: "500",
    designSpeed: "25",
    superelevation: "6",
    sideFrictionFactor: "0.13",
    stoppingSightDistance: "100",
    availableClearance: "20",
  });

  assert.equal(result.pt, 1300);
  assert.ok(Math.abs(result.centralAngleDegrees - (300 / 500) * (180 / Math.PI)) < 1e-10);
  assert.ok(Math.abs(result.tangent - 500 * Math.tan(0.3)) < 1e-10);
  assert.ok(Math.abs(result.pi - (1000 + result.tangent)) < 1e-10);
  assert.equal(result.radiusPasses, true);
});

test("derives a missing station from PC, PT, and tangent", () => {
  const result = calculateCurve({
    pcStation: "10+00",
    piStation: "",
    ptStation: "13+00",
    length: "",
    tangent: "250",
    designSpeed: "55",
    superelevation: "6",
    sideFrictionFactor: "0.13",
    stoppingSightDistance: "100",
    availableClearance: "20",
  });

  assert.equal(result.curveLength, 300);
  assert.equal(result.pi, 1250);
  assert.equal(formatStation(result.pt), "13+00.00");
});

test("derives geometry from all three stations and rejects inconsistent extra inputs", () => {
  const inputs = {
    pcStation: "10+00",
    piStation: "12+50",
    ptStation: "13+00",
    length: "",
    tangent: "",
    centralAngleDegrees: "",
    radius: "",
    designSpeed: "55",
    superelevation: "6",
    sideFrictionFactor: "0.13",
    stoppingSightDistance: "100",
    availableClearance: "20",
  };
  const result = calculateCurve(inputs);

  assert.equal(result.tangent, 250);
  assert.equal(result.curveLength, 300);
  assert.equal(formatStation(result.pt), "13+00.00");
  assert.throws(
    () => calculateCurve({ ...inputs, length: "301" }),
    /inconsistent/,
  );
  assert.throws(
    () => calculateCurve({
      ...inputs,
      ptStation: "",
      length: "300",
      radius: "500",
      centralAngleDegrees: "34.5",
    }),
    /inconsistent/,
  );
});

test("checks sight clearance when SSD extends beyond the curve length", () => {
  const result = calculateCurve({
    pcStation: "10+00",
    piStation: "12+50",
    length: "300",
    designSpeed: "55",
    superelevation: "6",
    sideFrictionFactor: "0.13",
    stoppingSightDistance: "400",
    availableClearance: "0",
  });

  const halfAngle = result.centralAngleDegrees * Math.PI / 360;
  const expected = result.middleOrdinate
    + ((result.stoppingSightDistance - result.curveLength) / 2) * Math.sin(halfAngle);
  assert.ok(Math.abs(result.requiredClearance - expected) < 1e-8);
  assert.equal(result.sightDistancePasses, false);
  assert.match(result.calculationSteps[4], /Sight clearance \(SSD > L\)/);
});

test("rejects inputs that cannot describe a finite simple curve", () => {
  assert.throws(
    () => calculateCurve({
      pcStation: "10+00",
      piStation: "11+00",
      length: "200",
      designSpeed: "55",
      superelevation: "6",
      sideFrictionFactor: "0.13",
      stoppingSightDistance: "100",
      availableClearance: "0",
    }),
    /L must be less than 2T/,
  );
  assert.throws(
    () => calculateCurve({
      pcStation: "12+00",
      piStation: "11+00",
      length: "100",
      designSpeed: "55",
      superelevation: "6",
      sideFrictionFactor: "0.13",
      stoppingSightDistance: "100",
      availableClearance: "0",
    }),
    /PI station must be greater/,
  );
});

test("validates design and sight-distance inputs", () => {
  const inputs = {
    pcStation: "10+00",
    piStation: "12+50",
    length: "300",
    designSpeed: "55",
    superelevation: "6",
    sideFrictionFactor: "0.13",
    stoppingSightDistance: "100",
    availableClearance: "20",
  };
  assert.throws(() => calculateCurve({ ...inputs, superelevation: "13" }), /between 0 and 12/);
  assert.throws(() => calculateCurve({ ...inputs, sideFrictionFactor: "0" }), /positive number/);
  assert.throws(() => calculateCurve({ ...inputs, availableClearance: "-1" }), /zero or greater/);
});
