"""
Central bank decision calendar (2027)

Every date below was copied from the central bank's own website on 20 Dec 2026
(source_url). Central banks publish next year's dates once a year, so this file
needs a yearly update: add the 2028 dates when they are announced (usually mid-year).

"date" is the day the DECISION IS ANNOUNCED (for two-day meetings: the second day).
Meetings without a rate decision (the Fed's 26-27 Oct 2027 strategy meeting) are left out.
"tags" mark what comes with the decision:
    SEP = Fed Summary of Economic Projections (the "dot plot")
    MPR = Monetary Policy Report / forecast round (BoE, BoC)
    SMP = RBA Statement on Monetary Policy (forecasts)
    OUTLOOK = BoJ Outlook for Economic Activity and Prices
    CIF = SNB conditional inflation forecast (published at every assessment)
    PC  = press conference
Announcement times are the banks' usual times, in local time.
"""

BANKS = [
    {
        "id": "fed", "name": "Federal Reserve (FOMC)", "short": "Fed", "region": "us",
        "rate_name": "Federal funds target range (BIS series = mid-point)",
        "inflation_target": 2.0, "inflation_measure": "PCE inflation",
        "announce": "14:00 New York time (20:00 Amsterdam); press conference 14:30",
        "after": "Minutes published 3 weeks after each meeting.",
        "source_url": "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
        "note": "Seven decisions, per the Fed's revised schedule of 12 Nov 2026. The 26-27 Oct "
                "meeting covers policy strategy only, with no rate decision, so it is not listed. "
                "Each date is tentative until confirmed at the preceding meeting.",
        "meetings": [
            {"date": "2027-01-27", "days": "26-27 Jan", "tags": ["PC"]},
            {"date": "2027-03-17", "days": "16-17 Mar", "tags": ["PC", "SEP"]},
            {"date": "2027-04-28", "days": "27-28 Apr", "tags": ["PC"]},
            {"date": "2027-06-09", "days": "8-9 Jun", "tags": ["PC", "SEP"]},
            {"date": "2027-07-28", "days": "27-28 Jul", "tags": ["PC"]},
            {"date": "2027-09-15", "days": "14-15 Sep", "tags": ["PC", "SEP"]},
            {"date": "2027-11-17", "days": "16-17 Nov", "tags": ["PC", "SEP"]},
        ],
    },
    {
        "id": "ecb", "name": "European Central Bank", "short": "ECB", "region": "eurozone",
        "rate_name": "Key ECB rate (BIS series)",
        "inflation_target": 2.0, "inflation_measure": "HICP inflation",
        "announce": "14:15 Frankfurt time; press conference 14:45",
        "after": "Account of the meeting published about 4 weeks later. Staff projections "
                 "in March, June, September and December.",
        "source_url": "https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html",
        "note": "The 28 Oct meeting is hosted by the Bulgarian National Bank.",
        "meetings": [
            {"date": "2027-02-04", "days": "4 Feb", "tags": ["PC"]},
            {"date": "2027-03-18", "days": "18 Mar", "tags": ["PC", "PROJ"]},
            {"date": "2027-04-29", "days": "29 Apr", "tags": ["PC"]},
            {"date": "2027-06-10", "days": "10 Jun", "tags": ["PC", "PROJ"]},
            {"date": "2027-07-22", "days": "22 Jul", "tags": ["PC"]},
            {"date": "2027-09-09", "days": "9 Sep", "tags": ["PC", "PROJ"]},
            {"date": "2027-10-28", "days": "28 Oct", "tags": ["PC"]},
            {"date": "2027-12-16", "days": "16 Dec", "tags": ["PC", "PROJ"]},
        ],
    },
    {
        "id": "boe", "name": "Bank of England (MPC)", "short": "BoE", "region": "uk",
        "rate_name": "Bank Rate",
        "inflation_target": 2.0, "inflation_measure": "CPI inflation",
        "announce": "12:00 London time, with the minutes and vote split",
        "after": "Minutes are released together with the decision.",
        "source_url": "https://www.bankofengland.co.uk/monetary-policy/upcoming-mpc-dates",
        "note": "",
        "meetings": [
            {"date": "2027-02-04", "days": "4 Feb", "tags": ["MPR"]},
            {"date": "2027-03-18", "days": "18 Mar", "tags": []},
            {"date": "2027-04-29", "days": "29 Apr", "tags": ["MPR"]},
            {"date": "2027-06-17", "days": "17 Jun", "tags": []},
            {"date": "2027-07-29", "days": "29 Jul", "tags": ["MPR"]},
            {"date": "2027-09-16", "days": "16 Sep", "tags": []},
            {"date": "2027-11-04", "days": "4 Nov", "tags": ["MPR"]},
            {"date": "2027-12-16", "days": "16 Dec", "tags": []},
        ],
    },
    {
        "id": "boj", "name": "Bank of Japan", "short": "BoJ", "region": "japan",
        "rate_name": "Uncollateralised overnight call rate target",
        "inflation_target": 2.0, "inflation_measure": "CPI inflation",
        "announce": "No fixed time: usually around midday Tokyo time on the second day; press conference 15:30",
        "after": "Summary of Opinions about 1 week later; minutes after the following meeting.",
        "source_url": "https://www.boj.or.jp/en/mopo/mpmsche_minu/index.htm",
        "note": "",
        "meetings": [
            {"date": "2027-01-22", "days": "21-22 Jan", "tags": ["PC", "OUTLOOK"]},
            {"date": "2027-03-18", "days": "17-18 Mar", "tags": ["PC"]},
            {"date": "2027-04-28", "days": "27-28 Apr", "tags": ["PC", "OUTLOOK"]},
            {"date": "2027-06-11", "days": "10-11 Jun", "tags": ["PC"]},
            {"date": "2027-07-22", "days": "21-22 Jul", "tags": ["PC", "OUTLOOK"]},
            {"date": "2027-09-22", "days": "21-22 Sep", "tags": ["PC"]},
            {"date": "2027-10-29", "days": "28-29 Oct", "tags": ["PC", "OUTLOOK"]},
            {"date": "2027-12-17", "days": "16-17 Dec", "tags": ["PC"]},
        ],
    },
    {
        "id": "boc", "name": "Bank of Canada", "short": "BoC", "region": "canada",
        "rate_name": "Target for the overnight rate",
        "inflation_target": 2.0, "inflation_measure": "CPI inflation",
        "announce": "09:45 Ottawa time; press conference 10:30",
        "after": "Summary of deliberations published about 2 weeks later.",
        "source_url": "https://www.bankofcanada.ca/2026/07/bank-canada-publishes-2027-schedule-policy-interest-rate-announcements-other-major-publications/",
        "note": "",
        "meetings": [
            {"date": "2027-01-27", "days": "27 Jan", "tags": ["PC", "MPR"]},
            {"date": "2027-03-03", "days": "3 Mar", "tags": []},
            {"date": "2027-04-28", "days": "28 Apr", "tags": ["PC", "MPR"]},
            {"date": "2027-06-02", "days": "2 Jun", "tags": []},
            {"date": "2027-07-21", "days": "21 Jul", "tags": ["PC", "MPR"]},
            {"date": "2027-09-08", "days": "8 Sep", "tags": []},
            {"date": "2027-10-27", "days": "27 Oct", "tags": ["PC", "MPR"]},
            {"date": "2027-12-08", "days": "8 Dec", "tags": []},
        ],
    },
    {
        "id": "rba", "name": "Reserve Bank of Australia", "short": "RBA", "region": "australia",
        "rate_name": "Cash rate target",
        "inflation_target": 2.5, "inflation_measure": "CPI inflation (target band 2-3%)",
        "announce": "14:30 Sydney time; media conference 15:30",
        "after": "Minutes published two weeks later.",
        "source_url": "https://www.rba.gov.au/schedules-events/calendar/index.html",
        "note": "",
        "meetings": [
            {"date": "2027-02-09", "days": "8-9 Feb", "tags": ["PC", "SMP"]},
            {"date": "2027-03-23", "days": "22-23 Mar", "tags": ["PC"]},
            {"date": "2027-05-04", "days": "3-4 May", "tags": ["PC", "SMP"]},
            {"date": "2027-06-22", "days": "21-22 Jun", "tags": ["PC"]},
            {"date": "2027-08-10", "days": "9-10 Aug", "tags": ["PC", "SMP"]},
            {"date": "2027-09-28", "days": "27-28 Sep", "tags": ["PC"]},
            {"date": "2027-11-02", "days": "1-2 Nov", "tags": ["PC", "SMP"]},
            {"date": "2027-12-14", "days": "13-14 Dec", "tags": ["PC"]},
        ],
    },
    {
        "id": "snb", "name": "Swiss National Bank", "short": "SNB", "region": "switzerland",
        "rate_name": "SNB policy rate",
        "inflation_target": 1.0, "inflation_measure": "CPI inflation (price stability = 0-2%)",
        "announce": "09:30 Zurich time; news conference 10:00",
        "after": "Quarterly assessments only: four decisions a year.",
        "source_url": "https://www.snb.ch/en/services-events/digital-services/event-schedule",
        "note": "",
        "meetings": [
            {"date": "2027-03-18", "days": "18 Mar", "tags": ["PC", "CIF"]},
            {"date": "2027-06-24", "days": "24 Jun", "tags": ["PC", "CIF"]},
            {"date": "2027-09-23", "days": "23 Sep", "tags": ["PC", "CIF"]},
            {"date": "2027-12-16", "days": "16 Dec", "tags": ["PC", "CIF"]},
        ],
    },
    {
        "id": "pboc", "name": "People's Bank of China", "short": "PBoC", "region": "china",
        "rate_name": "Policy rate (BIS series)",
        "inflation_target": 2.0, "inflation_measure": "CPI inflation (government target ~2%)",
        "announce": "No pre-announced meeting schedule. The Loan Prime Rate (LPR) is published "
                    "monthly, normally on the 20th at 09:00 Beijing time.",
        "after": "Policy changes can be announced at any time, often alongside State Council meetings.",
        "source_url": "",
        "note": "Shown for its rate and market signal only: there are no fixed decision dates.",
        "meetings": [],
    },
]

TAG_LABELS = {
    "PC": "Press conference",
    "SEP": "Economic projections + 'dot plot'",
    "MPR": "Monetary Policy Report (new forecasts)",
    "SMP": "Statement on Monetary Policy (new forecasts)",
    "OUTLOOK": "Outlook Report (new forecasts)",
    "PROJ": "New staff macroeconomic projections",
    "CIF": "Conditional inflation forecast (new forecasts)",
}
