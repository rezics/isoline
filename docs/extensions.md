# Education, economic activity and robot manipulation

The extension builder uses Python 3.9+ and the standard library. It reads the
reviewed extracts in [data/extensions](../data/extensions/) and the employment
catalog in the supplied [Atlas](../research/atlas-2026-12-29/data/Capability-Maps.json).
The snapshot was checked on 2026-12-28 UTC.

## Offline rebuild

From the repository root, stage a build and check the three files against the
reviewed maps.

```sh
python3 scripts/extensions.py --output .temp/ext/maps
for name in education economy embodied; do
  cmp "data/maps/$name.json" ".temp/ext/maps/$name.json" || exit 1
done
python3 -m unittest discover -s tests -p test_extensions.py -v
```

After reviewing any intentional changes, `python3 scripts/extensions.py` writes
the three maps to `data/maps/`. It leaves the other maps and releases alone.
The common map compiler packs the cells. Groups are editorial navigation aids.
Weights control area only.

| Map | Cells | Groups | Area | Evidence |
| --- | ---: | ---: | --- | --- |
| Education | 48 | 8 | 2,143 program codes | 1,211 links to 655 distinct occupations |
| Economy | 21 | 6 | 160,458,500 wage and salary jobs | 63 illustrative links |
| Embodied | 24 | 6 | Equal per task or suite within each setup | 116 reported rates from five paper versions |

The first two maps carry no score events. Each link points to an
`employment/<code>` cell. Any estimate inherits the limits and observation
dates of the available occupational task evidence. A missing result stays
unknown. These links cannot establish learning outcomes, automation rates or
economic value.

## Education

The [NCES CIP 2020 tree](https://nces.ed.gov/ipeds/cipcode/browse.aspx?y=56)
lists 50 two-digit series and 2,173 six-digit entries. Remove the two reserved
series (21 and 55) and all 30 six-digit entries titled “Reserved”. Count each
remaining six-digit code once under its two-digit prefix. The count describes
the breadth of the classification. A large cell need not have many students.
The extract preserves leading zeros, converts headings to sentence case and
removes terminal periods.

The [NCES and BLS crosswalk](https://nces.ed.gov/Ipeds/cipcode/post3.aspx?y=56)
matches CIP 2020 programs with SOC 2018 occupations by skills and knowledge.
It provides no graduate placement counts. Read the `CIP-SOC` worksheet,
ignore unmatched placeholders (`99.9999` and `99-9999`), and require an exact
code match in the Atlas BLS 2025 employment catalog. Also check that occupation
titles agree after removing case differences, punctuation and spaces.
Deduplicate occupations within each series. Keep 49.0109 in the count even
though the workbook omits it. Series 28, 32–37 and 53 have no eligible links.
Other series can still lack task evidence for a particular date.

To check the compact input against NCES, save both official files in scratch
space and compare the derived CSV. The workbook SHA-256 at review was
`ba3d59a191b9d977a5c457a66b9348c4f2f7963aafacf72c0b80113b46bf0ab8`.

```sh
mkdir -p .temp/ext/nces
curl -fsSL 'https://nces.ed.gov/ipeds/cipcode/browse.aspx?y=56' -o .temp/ext/nces/browse.html
curl -fsSL 'https://nces.ed.gov/ipeds/cipcode/Files/CIP2020_SOC2018_Crosswalk.xlsx' \
  -o .temp/ext/nces/CIP2020_SOC2018_Crosswalk.xlsx
python3 scripts/extensions.py --extract-nces .temp/ext/nces --output .temp/ext/extract
diff -u data/extensions/cip.csv .temp/ext/extract/cip.csv
```

The reader targets this workbook layout. A changed tree, sheet structure,
unmatched program set or link total needs review before refreshing the extract.

## Economy

Use [BLS Employment Projections, Table 2.1](https://www.bls.gov/emp/tables/employment-by-major-industry-sector.htm),
2025–35 edition, modified September 8, 2026. The table URL rolls forward.
[economy.csv](../data/extensions/economy.csv) pins its 21 sector rows and the
2025 employment column in thousands. Exclude totals, self-employment, the
historical 2015 column and projections. Multiply by 1,000 using decimal
arithmetic. The rounded rows sum to 100 fewer jobs than the published
160,458,600 subtotal. Keep the published row values unchanged.

Use the table's 2022 NAICS groupings, including 48, 492 and 493 for transport
and warehousing. Federal and state/local government have their own keys.
Public education and healthcare fall in government. Sectors 61 and 62 cover
only private establishments. Three occupations per row illustrate work such
as freight handling, trucking and logistics in transport. ISOLINE selected
these examples. They supply neither an official staffing matrix nor estimates
of the share of a sector employed in those occupations. An occupation can
appear in multiple sectors.

When updating, compare each sector, its ownership boundary and its base-year
column to the corresponding BLS row. Review the occupation examples and
update the vintage, expected totals and tests together. BLS releases its
statistics in the [public domain](https://www.bls.gov/opub/copyright-information.htm).

## Embodied

[robotics.json](../data/extensions/robotics.json) holds selected numerical
results. Each date is the UTC submission date of the specific arXiv version.
It does not establish when a trial ran or when a result first became public.
Each event links to the PDF page with its table. Keep physical evaluations,
SIMPLER visual matching (VM), SIMPLER variant aggregation (VA) and LIBERO
simulation separate. A simulated score provides no measurement on hardware.

| Version date | Primary source and locator | Included results |
| --- | --- | --- |
| 2024-05-09 | [X. Li et al., SIMPLER v1, Tables IV–V](https://arxiv.org/pdf/2405.05941v1#page=19) | Google Robot and WidowX, physical and simulated. Use the converged RT-1 checkpoint, RT-1-X, RT-2-X and Octo variants where evaluated. |
| 2024-09-05 | [Kim et al., OpenVLA v3, Table 12](https://arxiv.org/pdf/2406.09246v3#page=37) | LIBERO means for three policies. Each suite has three seeds with 500 trials each. |
| 2024-11-29 | [Q. Li et al., CogACT v1, Tables 1–2](https://arxiv.org/pdf/2411.19650v1#page=6) | CogACT rows for Google Robot VM and VA and WidowX VM. Supplementary Table II gives the counts, including five repetitions of 24 WidowX trials. |
| 2025-02-27 | [Kim et al., OpenVLA-OFT v1, Table I](https://arxiv.org/pdf/2502.19645v1#page=6) | Four OpenVLA configurations. PD and AC denote parallel decoding and action chunking. The full configuration adds wrist and state inputs. The caption reports 500 trials per suite. |
| 2025-10-11 | [Zheng et al., X-VLA v1, Table 2](https://arxiv.org/pdf/2510.10274v1#page=9) | X-VLA 0.9B, four LIBERO suite columns. Omit trial counts and the cross-suite average. |

The result vectors and optional trial counts follow the column order below.

| Setup | First | Second | Third | Fourth |
| --- | --- | --- | --- | --- |
| Google Robot | Can pickup mean | Object proximity | Drawer mean | Apple placement |
| WidowX | Spoon | Carrot | Blocks | Eggplant |
| LIBERO | Spatial | Object | Goal | Long |

Use final success for WidowX, excluding partial grasp scores. SIMPLER v1
reports fractions directly. Divide percentages from the other papers by 100.
Retain reported zeros. The optional `n` is the reported trial budget for a
task or suite. SIMPLER v1 physical Google Robot counts come from Appendix B.
Leave counts out for its simulation and WidowX rows because repeats differ
or denominators are ambiguous. Reported means can involve averaging and
rounding, so multiplying a score by `n` need not recover a success count.

For new results, check the version history and exact table, match the robot,
setup and column order, and retain the source unit. Skip copied baselines.
Review any change in training, sensors or evaluation protocol before comparing
scores. Create a separate setup when the measured outcome changes. Update
fixtures and compare the staged JSON to the reviewed extract. The maps retain
only aggregate facts, names, identifiers and source links. Paper figures,
benchmark instructions, datasets and model assets remain with their sources.
