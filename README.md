# CurveDesk

A lightweight browser calculator for simple horizontal curve geometry and preliminary design checks.

## Run locally

```sh
npm start
```

Then open [http://localhost:8000](http://localhost:8000). No dependencies or build step are required.

To open the calculator directly without starting a server, open `curvedesk.html`; it is a self-contained standalone page.

Run the calculation tests with:

```sh
npm test
```

## Inputs and outputs

- **PC, PI, and PT stations** — point of curvature, intersection, and tangency; enter station notation (for example `12+34.56`) or decimal feet. Leave unknown stations blank.
- **Curve length `L`, tangent `T`, central angle `Δ`, and radius `R`** — enter any two of these geometry values and at least one station reference. Alternatively, enter all three stations to derive `L` and `T`. PC + PI supplies `T`, and PC + PT supplies `L`; additional entered geometry is checked for consistency.
- **Design speed `V`** — mph, used to calculate minimum radius.
- **Superelevation `e`** — percent, converted to a decimal rate for the calculation.
- **Side-friction factor `f`** — enter the applicable value from the governing AASHTO 2024 criteria.
- **Required SSD and available clearance** — feet, used for the horizontal sight-distance check.
- **Missing station values** — calculated from the supplied station reference and derived `T` and `L`.
- **Tangent `T`, central angle `Δ`, and radius `R`** — derived for the simple circular curve from `L = RΔ` and `T = R tan(Δ/2)`, with `Δ` solved in radians.
- **Minimum radius** — calculated as `Rmin = V² / [15(e + f)]`, using US customary units (`V` in mph, `e` as a decimal).
- **Middle ordinate and external distance** — calculated as `M = R[1 − cos(Δ/2)]` and `E = R[sec(Δ/2) − 1]`.
- **Sight-distance check** — required clearance is calculated as `R[1 − cos(S/(2R))]` when SSD `S ≤ L`; for `S > L`, it uses `M + [(S − L)/2] sin(Δ/2)`. The required clearance is compared with the user-entered available inside clearance.
- **Calculation steps** — after calculating, the page displays the formulas with the values substituted for the current curve geometry, stationing, radius check, and sight-distance check.

## Assumptions and limitations

This is a preliminary geometry calculator, not a complete AASHTO design or compliance checker. It assumes US customary units, station segments of 100 feet, a simple circular curve, and stationing without equations. Inputs must define a positive tangent and a central angle strictly between 0 and 180 degrees to describe a finite simple circular curve. The user must supply the applicable AASHTO 2024 side-friction factor, required SSD, and measured available clearance; the calculator does not embed or select design tables.

Verify all criteria, assumptions, and results against the governing AASHTO edition and agency requirements before use in design.
