"""Quick live check on a handful of central sites: python tests/live_sample.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import run
from vacscan import discover
NAMES = sys.argv[1:] or ["IIT Hyderabad", "AIIMS Bhubaneswar", "ICMR", "NIT Goa", "ARIES Nainital", "WII Dehradun",
                         "ESIC", "IIT Indore", "NIT Uttarakhand", "IIIT Delhi", "AIIMS New Delhi", "CCRAS",
                         "IIG Mumbai", "HRI Prayagraj", "NIT Tiruchirappalli", "UPSC", "SSC", "IIT Delhi"]
srcs = [r for r in run.central_sources() if r["name"] in NAMES]
jobs = [(r["name"], r["website"], lambda log, n=r["name"], s=r["website"]:
         discover.discover(n, s, "central", max_pages=6, max_candidates=40, time_budget=180, log=log)[0]) for r in srcs]
run.run_group("central", jobs, 6, 6, "TEST central sample")
