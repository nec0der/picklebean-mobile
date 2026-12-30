# Pickleball App Competitive Landscape

**Last updated:** 2026-02-23 (from Discussion 09)

---

## Feature Gap Map

```
                    Court Quality    Real-time     Social        Scheduling
                    (static info)    Activity      (friends)     (plan ahead)

Pickleheads         ████████████     ░░░░░░░░░░    ░░░░░░░░░░    ░░░░░░░░░░
Google Maps         ██████░░░░░░     ░░░░░░░░░░    ░░░░░░░░░░    ░░░░░░░░░░
PicklePlay          ████████░░░░     ░░░░░░░░░░    ██░░░░░░░░    ████░░░░░░
Dink                ██░░░░░░░░░░     ░░░░░░░░░░    ████████░░    ████████░░
Pickler             ██░░░░░░░░░░     ░░░░░░░░░░    ██████░░░░    ██░░░░░░░░
Gravity (us)        ████████████     ████████████   ████████████  ████████████

████ = strong    ██ = partial    ░░ = missing/weak
```

**Key finding:** NOBODY does real-time activity. NOBODY combines court quality + social + real-time. The entire "is anyone playing there RIGHT NOW" question is unanswered.

---

## App-by-App Breakdown

### Court Finders

```
┌──────────────────────────────────────────────────────────────────┐
│ App              │ Primary      │ Filters        │ Social       │
├──────────────────┼──────────────┼────────────────┼──────────────┤
│ Pickleheads      │ Court search │ Indoor/outdoor │ None         │
│                  │              │ Distance       │              │
│                  │              │ Free/paid      │              │
├──────────────────┼──────────────┼────────────────┼──────────────┤
│ Places2Play      │ Court search │ Location       │ None         │
│                  │              │ Court type     │              │
├──────────────────┼──────────────┼────────────────┼──────────────┤
│ PicklePlay       │ Court search │ Location       │ Basic groups │
│                  │ + booking    │ Availability   │              │
├──────────────────┼──────────────┼────────────────┼──────────────┤
│ Google Maps      │ POI search   │ All standard   │ Reviews      │
│                  │              │ map filters    │              │
└──────────────────┴──────────────┴────────────────┴──────────────┘
```

### Social / Community Apps

```
┌──────────────────────────────────────────────────────────────────┐
│ App              │ Primary      │ Filters        │ Courts       │
├──────────────────┼──────────────┼────────────────┼──────────────┤
│ Pickler          │ Social feed  │ Skill level    │ Basic        │
│                  │ + matching   │ Location       │              │
├──────────────────┼──────────────┼────────────────┼──────────────┤
│ Dink             │ Player       │ Rating, gender │ Venue-linked │
│                  │ matching     │ Distance, time │              │
├──────────────────┼──────────────┼────────────────┼──────────────┤
│ PlayTime         │ Session      │ Time, skill    │ Location     │
│ Scheduler        │ scheduling   │ Court type     │              │
└──────────────────┴──────────────┴────────────────┴──────────────┘
```

### Rating / Competitive

```
┌──────────────────────────────────────────────────────────────────┐
│ App              │ Primary      │ Filters        │ Social       │
├──────────────────┼──────────────┼────────────────┼──────────────┤
│ Dupr             │ Player       │ Rating, age    │ Basic        │
│                  │ ratings      │ Location       │              │
├──────────────────┼──────────────┼────────────────┼──────────────┤
│ PB Brackets      │ Tournament   │ Skill level    │ Team-based   │
│                  │ management   │ Format         │              │
└──────────────────┴──────────────┴────────────────┴──────────────┘
```

---

## Gravity's Positioning

```
Pickleheads: "Find a pickleball court."
             → static directory, no activity data
             → Moat: none — anyone can scrape court locations

Gravity:     "Find a game."
             → live activity, social signals, smart recommendations
             → Moat: network effect — more users = more check-ins = more accuracy
```
