"""
Every number the social model runs on, in one place, with the reason for it.

These are design choices, not measurements. They were picked so that a town
on screen meets, talks and changes its mind at a believable rate, and they
are held to the ranges in ``scripts/social_report.py``. None of them is
fitted to a real electorate, and none should be: tuning them until a run
matches a real result would turn a story about deliberation into an implied
forecast (see RESPONSIBLE_USE.md).

The findings named here are the ones a choice leans on. They argue for a
direction, never for a value.
"""

from __future__ import annotations

# ── Where a resident starts ───────────────────────────────────────────────
# A persona's first concern outweighs its fifth about seven to one.
ISSUE_RANK_WEIGHTS = (1.0, 0.6, 0.4, 0.25, 0.15)
# The declared lean is a nudge on top of the issues, not a decision: somebody
# who only just leans can still be talked out of it.
SEED_LEAN_BONUS = 0.10
# Enough noise that two like-minded neighbors are not the same person.
SEED_NOISE = 0.03
# Party pull, scaled by how loyal the persona is.
PARTY_SAME = 1.0
PARTY_OTHER = -0.4
# People who joined a party are harder to move than people who did not.
DEFAULT_PERSUADABILITY_REGISTERED = 0.35
DEFAULT_PERSUADABILITY_UNAFFILIATED = 0.6
# Someone still making up their mind takes more in than someone who has.
STILL_LOOKING = 0.15
PERSUADABILITY_CAP = 0.8
# Having said the same thing evening after evening, people are harder to move.
SET_BY_HABIT = 0.35
HABIT_READOUTS = 8
# How far the badge pulls, when the persona does not say.
DEFAULT_LOYALTY_REGISTERED = 0.5
DEFAULT_LOYALTY_UNAFFILIATED = 0.1
# Most people half listen to the news.
DEFAULT_MEDIA_DIET = 0.5
# A fence-sitter starts this close to even, so what they hear decides them.
FENCE_START = 0.15  # share of UNDECIDED_MARGIN

# ── Reading a stance off the ledger ───────────────────────────────────────
# Closer than this between the top two and a resident has not decided.
UNDECIDED_MARGIN = 0.12
# Once decided, they let go only below this, and only if it was so the evening
# before as well: minds are stickier than sums.
HOLD_BAND = 0.06
# One person's say-so does not settle anyone; three different sources can.
SOURCES_TO_SETTLE = 3
# A push smaller than this does not count as having argued for something.
SOURCE_FLOOR = 0.004
# How sure they say they are: mostly how far ahead their choice is, so that a
# town of people who agree is not a town of people all equally certain.
CONFIDENCE_BASE = 30.0
CONFIDENCE_SPAN = 50.0
CONFIDENCE_SCALE = 0.9
# Having heard a few things at all is worth a little.
EVIDENCE_BONUS = 1.0
EVIDENCE_CAP = 5
# Holding a view for days firms it a little on its own.
STREAK_CONF = 10.0
# Somebody undecided is never reported as sure, only as nearer to deciding.
UNDECIDED_CONF_BASE = 20.0
UNDECIDED_CONF_SLOPE = 150.0
UNDECIDED_CONF_CAP = 40.0

# ── Headlines, events and time ────────────────────────────────────────────
# A headline weighs about as much as one good argument, and everyone hears it.
NEWS_GAIN = 0.40
# News on somebody else's issue still lands a little.
NEWS_ISSUE_FLOOR = 0.25
# Pushes away from the current favourite land slightly softer.
CONFIRMATION = 0.9
# Between beats every push eases back toward who they are: half in about 8 days.
DRIFT = 0.03
# Each time they say where they stand it becomes a little more of who they
# are, so settling down is not undone by a few quiet days.
GROWS_IN = 0.40
# What the town is talking about lands up to a third harder.
SALIENCE_FLOOR = 0.7
SALIENCE_GAIN = 0.6
# Attention climbs over a campaign: the last week counts for more than the first.
ATTENTION_FLOOR = 0.7
ATTENTION_CEILING = 1.3
# In the last fifth of the calendar, fence-sitters who lean start to go with
# it: rarely at first, one evening in three by the end.
LATE_DECIDER_WINDOW = 0.2
LATE_DECIDER_RATE = 0.35

# ── How an argument lands ─────────────────────────────────────────────────
# Further away than this and a case is heard, not weighed (bounded confidence).
EPS_GAP = 0.9
# How much of an unheard argument an average listener takes in at once.
LEARN = 0.90
# What "average" means there.
AVERAGE_PERSUADABILITY = 0.4
# The most that every case on one issue can ever be worth, before its weight.
ARGUMENT_GAIN = 0.56
# A good point on somebody else's subject still counts for something.
ISSUE_FLOOR = 0.25
# Hearing your own side again firms you less than hearing the other moves you.
REINFORCE = 0.6
# Mild motivated reasoning: congenial points go in easier, more so when sure.
BIAS_BETA = 0.5
# Speakers are busy speaking. The person only listening takes in the most.
ROLE_WEIGHT = {"initiator": 0.70, "respondent": 0.85, "listener": 1.10}
# A case lands better when the people you last talked with hold it too.
BACKING_FLOOR = 0.75
BACKING_SPAN = 0.50
BACKING_PARTNERS = 6
# A story sticks slightly better than a figure, a figure than a principle.
KIND_WEIGHT = {"story": 1.15, "number": 1.0, "record": 1.0, "principle": 0.9}
# Asking about a point spreads it more weakly than making it.
WONDER_WEIGHT = 0.6
# Repeating something firms the speaker's own hold on it a little.
SAYING_IT = 0.05
# A case against is one step further from what the option itself claims.
AGAINST_QUALITY = 0.75
# Whom people believe: whoever they know well, then a little extra for a
# neighbor and for their own side. A fresh quarrel costs most of a friendship.
TRUST_BASE = 0.35
TRUST_TIE = 0.45
TRUST_SAME_TOWN = 0.10
TRUST_SAME_SIDE = 0.10
TRUST_STRAIN = 0.30
TRUST_MIN = 0.1

# ── What people already know when a run begins ────────────────────────────
# Their own best reasons, on the issues they lead with.
KNOW_OWN = 0.60
# The rest of their side's case: the written voices know it best.
KNOW_SIDE_VOICE = 0.48
KNOW_SIDE_NEIGHBOR = 0.38
# What they hold against the others.
KNOW_RIVAL = 0.42
# What they have half heard of the other side's reasons.
KNOW_HEARSAY = 0.15
# A fence-sitter holds the same reasons more loosely.
KNOW_UNSURE = 0.6
# Something heard once fades by the week's end; an answer fades half as fast.
FADE = 0.03

# ── Answering ─────────────────────────────────────────────────────────────
# A good answer takes nearly half the wind out of a point, for one listener.
ANSWER = 0.45
# Below this strength people do not trust a reply enough to use it.
ANSWER_FLOOR = 0.26
# "It comes second for me" concedes the point, so it blunts it only partly.
WEIGH = 0.45
# Rather less than half the time; the rest admit they have no answer.
WEIGH_CHANCE = 0.45
WEIGH_FLOOR = 0.20
# An argument already used on this person is worth half to its owner.
USED_BEFORE = 0.5
# How firmly a case must be held before someone opens with it, adds it, or cuts in with it.
RAISE_FLOOR = 0.12
ADD_FLOOR = 0.20
CHIME_FLOOR = 0.25
# Someone who agrees usually has more to say than "I agree".
ADD_CHANCE = 0.70
# Agreeing and then changing the subject happens, but less often.
ADD_ELSEWHERE_CHANCE = 0.40
# Two people who agree soon get on to the dog.
DRIFT_CHANCE = 0.45
# People answer back, and others cut in, more often than not and not always.
REPLY_CHANCE = 0.60
CHIME_CHANCE = 0.60

# ── Choosing what to bring up ─────────────────────────────────────────────
# Their best reason first, bent toward what the other person cares about.
RAISE_RANK = 0.5
RAISE_CARES_FLOOR = 0.35
# People make their own case more readily than they knock somebody else's.
RAISE_AGAINST = 0.55
# Not the same thing to the same person, nor the same subject three times running.
RAISE_AGAIN = 0.2
RAISE_SAME_ISSUE = 0.45
# Nor the same story to everyone they meet: about a day and a half apart.
RAISE_SAME_STORY = 0.4
STORY_KEEPS_TALKS = 5
# What was in the news, and what they heard in another town.
RAISE_IN_THE_NEWS = 1.6
RAISE_FROM_AWAY = 2.0
IN_THE_NEWS_BEATS = 3
# Enough chance that a person is not a jukebox.
RAISE_SPREAD = (0.7, 1.3)

# ── Who meets whom ────────────────────────────────────────────────────────
# Most people do not talk politics three times a day. Unfinished business
# makes anyone likelier to go and find someone.
OPEN_VOICE = 0.36
OPEN_NEIGHBOR = 0.12
OPEN_UNFINISHED = 0.35
# What draws one person to another, added up.
W_TIE = 1.6  # knowing each other
W_PLACE = 1.7  # already standing there: the strongest everyday pull
W_UNFINISHED = 2.6  # owed answers and errands beat convenience
W_CURIOUS = 1.2  # a visitor, or someone who has just changed their mind
W_SAME_SIDE = 0.5  # kept small: this is the constant that most enlarges a leader
W_SHARED_ISSUE = 0.4  # something in common to talk about
W_JUST_TALKED = 1.8  # and what pushes them apart
W_STRAIN = 1.6
# How long "we just talked" lasts: gone in two or three days.
JUST_TALKED_BEATS = 4.0
# A person at another stop is worth less the longer the walk.
REACH_PIXELS = 260.0
REACH_GAIN = 0.55
# Chance in the choice, so the highest score usually but not always wins.
CHOICE_NOISE = 0.45
# The odds of turning to a stranger, falling as you come to know people.
NEW_FACES = 3.0
# Most talk is between two; three is common, four is rare, five is a crowd.
THIRD_JOINS = 0.52
FOURTH_JOINS = 0.42
# How long a change of mind stays news in town.
CURIOUS_BEATS = 6
CURIOUS_CHANGED = 0.8
CURIOUS_VISITOR = 0.4
CURIOUS_UNDECIDED = 0.35
CURIOUS_OTHER_SIDE = 0.12
# How strongly each kind of unfinished business pulls (times W_UNFINISHED).
PULL_ANSWER = 1.0
PULL_HELP = 0.9
PULL_ERRAND = 0.85
PULL_OPEN = 0.3

# ── Ties ──────────────────────────────────────────────────────────────────
# People who keep disagreeing still become friends, only a little slower.
TIE_SAME_SIDE = 0.06
TIE_ACROSS = 0.045
TIE_REPAIRED = 0.08

# ── Unfinished business ───────────────────────────────────────────────────
# One open question at a time: more and nobody could follow them.
OPEN_QUESTIONS = 1
# It has to be about something they care about.
QUESTION_WEIGHT = 0.18
# It stays longest with someone who had no answer, less with someone undecided
# who listened, least with someone who got the last word wrong.
QUESTION_CHANCE = 0.75
QUESTION_CHANCE_UNSURE = 0.60
QUESTION_CHANCE_REBUTTED = 0.45
# Two to four days to find an answer before the point settles in by itself.
QUESTION_BEATS = (7, 12)
# An answer not brought back within three days is let go.
ANSWER_KEEPS_BEATS = 9
# A point nobody answered goes more than halfway in, by itself.
UNANSWERED_SETTLES = 0.60
# A headline that speaks to the question takes half the force out of it.
NEWS_ANSWERS = 0.5
# Chance per talk beat of making the trip when an errand is in another town.
ERRAND_TRIP = 0.40
# People are a little late with things.
ERRAND_GRACE_BEATS = 2

# ── Quarrels and making up ────────────────────────────────────────────────
# Rare, likelier between two people who are sure and not yet friends.
QUARREL_BASE = 0.05
QUARREL_HEAT = 0.17
# It undoes about half a friendship, eases by itself in five days, and leaves
# a trace even when they make up.
STRAIN_ADDED = 0.45
STRAIN_EASES = 0.03
STRAIN_LEFT = 0.05
# Nobody makes up the same afternoon; old friends do it soonest.
REPAIR_AFTER_BEATS = 3
REPAIR_BASE = 0.28
REPAIR_TIE = 0.40
# After a week of not making up, they have simply drifted.
QUARREL_LASTS_BEATS = 21

# ── What a talk did to someone ────────────────────────────────────────────
# A change in margin smaller than this is nobody's news.
MOVED = 0.02

# When a mind changes with no push behind it since the last read-out, the
# reason is looked for this far back: about three days.
LOOK_BACK_BEATS = 9

# ── A model speaking for a resident ───────────────────────────────────────
# At a read-out a model may state only a stance the resident's own reasons
# have brought this close. Left to state anything, models drift to their own
# lean and to each other.
REACHABLE_GAP = 0.25

# What the budget guard expects a voice to cost in talk per beat (measured with
# scripts/social_report.py).
CALLS_PER_VOICE_TALKING = 0.9

# ── Voting ────────────────────────────────────────────────────────────────
# Most people go, the sure a little more than the unsure, and nobody is bound
# to. This moves characters about on the day; it is not a model of turnout.
TURNOUT_BASE = 0.55
TURNOUT_CONF = 0.35
TURNOUT_REGISTERED = 0.07
TURNOUT_FLOOR = 0.3
TURNOUT_CEIL = 0.97
# The share of a town that votes on each election-day beat; evening takes the rest.
VOTE_SHARES = {"early": 0.35, "midday": 0.30}
