"""
How the mock answers a visitor: from what the prompt says about the resident.

A real model reads the same prompt and finds its own words. The mock looks in it
for what was asked: something about their life, somebody they know, where they
stand, a subject they have words of their own on. For everything else people
say to each other (hello, thanks, sorry, "why?", an insult, a joke) it uses the
lines the prompt gives for that kind of moment, so a baker and a rabbi do not
shrug alike. The same question at the same point of the same conversation always
gets the same answer, and nothing is said twice while there is another way to
say it.
"""

from __future__ import annotations

import re

from ..community import grammar
from ..community.typeset import typeset
from ..core.names import also_called, known_as
from ..core.numbers import in_words
from ..simulation.issues import SYNONYMS, Issue, IssueIndex
from ..simulation.prompts import MOMENTS

# What nobody has written for them, because it depends on what was asked. {it} is
# something that matters to them, {who} somebody they know, {said} what that
# person told them, {aside} a remark of their own about nothing much. Nothing
# here has them voting: some residents cannot.
_HELLO = ("Hello. {aside}", "Hi there. {aside}", "Good to see you. {aside}")
_THANKED = ("Any time.", "Don’t mention it.", "Sure. Come by again.")
_FORGIVEN = ("It’s all right.", "Forget it.")
_NOT_REAL = (
    "No, I’m a character in a simulation, and a program speaks for me. Ask me anyway.",
    "I’m made up, and nobody here is counted in any poll. I’ve got opinions all the same.",
)
_CANNOT_VOTE = ("I can’t vote in this one. I still have a view.", "They don’t give me a ballot.")
_STANDS = ("{leaning}, if you’re asking me today.", "{leaning}. That could still change.")
_NOT_SETTLED = (
    "I haven’t settled it. It’ll come down to {it}.",
    "A straight answer about {it}. That would do it.",
    "I’m still listening. What I’m listening for is {it}.",
)
_WOULD_TAKE = (
    "It would take a straight answer about {it}, and from the other side.",
    "Not much, but I’m not made of stone. I’d hear anybody out about {it}.",
)
_FIRST_OF_ALL = ("{It}, before anything else.", "If I had to pick one thing? {It}.")
_ABOUT_THAT = ("That one’s close to home.", "I think about that most days.")
_THE_OPTIONS = ("It’s {options}. That’s the short version.", "It comes down to {options}.")
_NOBODY_YET = ("Not lately. People have tried.", "Not this week.")
_CAME_CLOSE = (
    "{who} came close. “{said}”",
    "I’ve been turning over something {who} said. “{said}”",
)
_ONE_OF_THEM = (
    "Depends who you ask. {who} told me, “{said}”",
    "You hear all kinds of things. “{said}” That was {who}.",
)
_ASK_THEM = (
    "Depends who you ask. I’d start with {who}.",
    "You’d get a different answer at every door. Try {who}.",
)
_EVERY_DOOR = ("You’d get a different answer at every door.",)
_TRUSTED = (
    "{who}, most days. We don’t agree on everything, and I hear about it.",
    "I’d ask {who} before I asked the television.",
)
_KNOWS = {
    "friend": "{who}? We’re friends.",
    "old friend": "{who}? We go back a long way.",
    "neighbor": "{who}? We’re neighbors.",
    "colleague": "{who}? We know each other from work.",
    "customer": "{who}? We’ve done business.",
    "family": "{who}’s as good as family.",
}
_KNOWS_THEM = "{who}? Sure. We know each other."
_NO_SUCH_PERSON = ("I don’t know a {who}. Should I?", "{who}? I don’t think we’ve met.")
_ADVICE = (
    "I can tell you what I think. I can’t tell you what to do.",
    "Talk to people. Not only the ones you like.",
    "Ask somebody who disagrees with me, too. Then make up your own mind.",
)
_SOMEWHERE_TO_EAT = (
    "Ask around. Everybody’s got a place, and everybody’s wrong about it.",
    "Wherever there’s a line. People here don’t stand in one for nothing.",
)
_THEIR_PLACE = ("{place}. I may be biased.", "Mine. {place}.")
_LIKES_IT = ("Most days. {aside}", "I’m still here, so I must. {aside}")
_AGE = ("{age}. Do I look it?", "{age}, last I counted.", "{age}. Don’t spread it around.")
#: "Are you married?" by the first word of what the file says about their home.
_AT_HOME = (
    ("married", ("I am. Ask at home who’s in charge.", "I am, and it’s going fine. I’ll check.")),
    ("widowe", ("I was. Not any more.",)),
    ("divorced", ("Not any more.",)),
    ("single (?:mother|father|parent)", ("No. It’s just me and the kids.",)),
    ("roommates", ("No. I have roommates.",)),
    ("lives with", ("No, but it’s a full house.",)),
    ("multigen", ("It’s a full house, is all I’ll say.",)),
    ("", ("No. It’s just me.",)),
)
_STUCK = ("I don’t know.", "I couldn’t tell you.")
_INSULTED = ("There’s no call for that.", "I think we’re done for today.")


#: The few words a neighbor puts in front of a point: nobody passes those on.
_OPENERS = re.compile(rf"^{grammar.openers().pattern}")


def _any(words: str) -> re.Pattern[str]:
    return re.compile(rf"\b(?:{words})\b", re.IGNORECASE)


# ── What was asked ─────────────────────────────────────────────

_ASKS_IF_REAL = _any(
    r"are you (?:just )?(?:an? )?(?:real|human|person|ai|bot|chatbot|robot|program)|real person|"
    r"is (?:this|any of this) (?:real|a (?:simulation|poll|game))|the polls say"
)
_ASKS_WHAT_IT_IS_ABOUT = _any(
    r"who(?:['’]?s| is| are| all is) (?:all )?(?:running|on the ballot)|what are (?:the|my) "
    r"(?:options|choices)|(?:what(?:['’]?s| is) )?(?:this|the) (?:election|vote|meeting)"
    r"(?: all)? about"
)
_ASKS_ABOUT_VOTING = _any(r"vot(?:e|ing)|ballot")
_ASKS_WHERE_THEY_STAND = _any(
    r"decid\w*|cho(?:ose|ice|sen)|vot(?:e|ing) for|(?:will|are|do|did) you vot\w*|lean\w*|support\w*|"
    r"undecided|doubts?|(?:made?|make) (?:up )?your mind|who do you (?:like|want)"
)
_ASKS_WHAT_WOULD = _any(r"would|could|might|help|chang\w+")
_ASKS_WHO_MOVED_THEM = _any(
    r"(?:anybody|anyone|somebody|who|what) (?:has |ever )?chang\w+ your mind"
)
_ASKS_WHAT_MATTERS = _any(
    r"matters?|important|worr(?:y|ies|ied)|care about|on your mind|keeps? you up|issues?"
)
_ASKS_WHOM_THEY_TRUST = _any(
    r"whose opinion|(?:who|whom) do you (?:trust|believe|listen to|talk (?:to|with))"
)
_ASKS_ABOUT_OTHERS = _any(
    r"(?:your|the) neighbou?rs?|(?:other|most) people|people (?:around )?here|everybody else|"
    r"everyone else|(?:the|this) town think"
)
_ASKS_IF_THEY_KNOW = re.compile(r"\b[Dd]o you know (?:a |an )?([A-Z][\w’'-]+)")
_ASKS_ADVICE = _any(r"advice|should i|recommend\w*|any tips|new (?:here|in town)|moved here")
_ASKS_AGE = _any(r"how old|your age|what age")
_ASKS_MARRIED = _any(r"married|(?:a|your) (?:husband|wife|partner|spouse)|single|live alone")
_ASKS_KIDS = _any(r"(?:any|have|your) (?:kids|children)|a (?:mother|father|parent)|grandkids")
_ASKS_WORK = _any(
    r"what do you do(?! (?:for fun|in your|when|about|after))|(?:for|a) (?:a )?living|your (?:job|work)|"
    r"where do you work|you work"
)
_ASKS_HOME = _any(r"where (?:do|are) you (?:live|from)|you from (?:here|around here)")
_ASKS_IF_THEY_LIKE_IT = _any(r"like (?:it|living) (?:here|in)|like (?:this|the) (?:town|place)")
_ASKS_WHERE_TO_EAT = _any(
    r"(?:place|where|somewhere) to eat|(?:good|best|favorite) (?:food|restaurant|coffee|pizza)"
)
_ASKS_FOR_NOTHING_MUCH = _any(
    r"joke|funny|for fun|hobb(?:y|ies)|breakfast|lunch|dinner|weekend|your day|day (?:like|going)|"
    r"weather|free time|nice out|cold out|hot out|rain(?:ing)?|snow(?:ing)?|sunny"
)
_ASKS_FOR_MORE = _any(
    r"why(?: not)?|how (?:so|come)|really|go on|and|so|(?:tell me|say) more|what do you mean|"
    r"like what|such as|for example|meaning|what|huh|i don['’]?t (?:get|understand)(?: it| that)?"
)
_ASKS_BACK = _any(r"(?:what|how) about you(?:rself)?|and you")
_ASKS_SOMETHING = re.compile(
    r"\?|^\W*(?:and |so |but )?(?:who|whom|whose|what|when|where|which|why|how|do|does|did|are|is|"
    r"was|were|can|could|would|will|should|have|has|tell)\b",
    re.IGNORECASE,
)
_SAYS_HELLO = _any(
    r"hi|hiya|hello|hey|howdy|yo|sup|good (?:morning|afternoon|evening)|how are you(?: doing| today)?|"
    r"how(?:['’]?s| is) it going|what['’]?s up|nice to meet you"
)
_SAYS_GOODBYE = _any(
    r"bye|goodbye|good ?night|see (?:you|ya)(?: around| later| soon| tomorrow)?|take care|so long|"
    r"(?:gotta|got to|have to|should) go|talk (?:to you )?later|have a (?:good|nice|great) \w+"
)
_SAYS_THANKS = _any(r"thanks?|thank you|appreciate (?:it|that)")
_SAYS_SORRY = _any(r"sorry|apologi[sz]e|my (?:bad|fault)|out of line")
_SAYS_YES = _any(
    r"ok(?:ay)?|yes|yeah|yep|sure|right|fine|cool|i see|got it|hm+|uh huh|all ?right|true|nice|"
    r"interesting|good|great|makes sense|whatever|lol|haha|ha"
)
_SAYS_NO = _any(r"no|nope|nah|not really|never mind|dunno|idk|i don['’]?t know|i guess not|maybe")

#: Words that say how a thing is asked, or that turn up in anybody's mouth.
_COMMON = frozenset(
    "about after again ago all always and another any anybody are around ask back because been "
    "before being best big but can change changed come cost could day days did does doing down "
    "each eat election end even ever every everybody everything far few find first for friend "
    "from gave get give going good got had happen happened has have having hear hello help her "
    "here hey him his how hundred into its just keep kind know leave left let like live living "
    "long look lot made make man many matter mind month more most much need never new nice "
    "nothing now off old one only opinion other our out over own people person place places put "
    "question real really running said same say says see she should some somebody something start "
    "still stop sure take talk tell than that the them then there these they thing think this "
    "those thousand time today told tonight too town two use very want was way weather week well "
    "what when where whether which while who whole whose why will with word worrie worried worry "
    "would year yes yet you young your yourself".split()
)
#: The longest reason that can be given in passing.
_A_SENTENCE = 130
_VISITOR = "You're having a casual conversation with"


# ── What is about what ─────────────────────────────────────────


def _words(text: str) -> set[str]:
    """The words that say what a text is about, without their endings: "taxes"
    and "tax" are one word."""
    words = {w for w in re.findall(r"[a-z0-9$]{3,}", text.lower()) if w not in _COMMON}
    singular = {w if len(w) == 3 else re.sub(r"(?<!s)s$", "", w) for w in words}
    return {w if len(w) == 3 else w.removesuffix("e") for w in singular - _COMMON}


def _alike(a: str, b: str) -> bool:
    """ "health" and "healthcare", "immigrant" and "immigration"."""
    short, long = sorted((a, b), key=len)
    return a == b or (len(short) >= 6 and (long.startswith(short) or a[:7] == b[:7]))


class _Ear:
    """Tells how much one text has to do with another. A word in common counts
    twice, a subject in common ("ICE" and "deportation") once."""

    def __init__(self) -> None:
        self.subjects = IssueIndex([Issue(k, k, words) for k, words in SYNONYMS.items()])

    def near(self, one: str, two: str) -> int:
        shared = sum(any(_alike(a, b) for b in _words(two)) for a in _words(one))
        about = self.subjects.match(one)
        return 2 * shared + (about is not None and about == self.subjects.match(two))


# ── Reading the prompt ─────────────────────────────────────────


def subject(note: str) -> str | None:
    """A concern the way they would name it: no brackets, no afterthought, and
    "my rent" where the file says "her rent". None when the note can only be
    said about them and not by them."""
    said = re.split(r"\s[—–]\s|,\s", re.sub(r"\s*\([^()]*\)", "", note))[0].strip(" .;:")
    said = re.sub(r"^(?:his|her|their)\b", "my", said)
    said = re.sub(r"^(?=(?:son|daughter|wife|husband|mother|father)['’]s\b)", "my ", said)
    # "destroying his two cars" is theirs; "show Theo his grandfather's work" is not.
    said = re.sub(r"(\b[a-z]\w* )his\b", r"\1my", said)
    if len(said) > 30 and not re.search(r"\b(?:who|whether|how|what|that)\b", said):
        said = said.split(" and ")[0]
    return None if re.search(r"\b(?:he|she|him|his|hers?|they|their|them)\b", said) else said


class _Resident:
    """The parts of a chat prompt that a question can touch."""

    def __init__(self, prompt: str) -> None:
        def section(title: str) -> str:
            return prompt.partition(f"--- {title} ---\n")[2].partition("\n\n---")[0]

        def line(start: str) -> str:
            found = re.search(rf"^{start}: (.+)$", prompt, re.MULTILINE)
            return found.group(1) if found else ""

        #: What they say, and what each thing is about.
        self.lines = {
            said: about
            for about, said in re.findall(
                r"^(?:(.+?): )?“(.+)”$", section("IN YOUR OWN WORDS"), re.MULTILINE
            )
        }
        #: What they say at one kind of moment or another.
        named = {name: moment for moment, name in MOMENTS.items()}
        self.ways = {
            named[name]: re.findall(r"“(.+?)”(?= “|$)", said)
            for name, _, said in (x.partition(": ") for x in section("HOW YOU TALK").splitlines())
            if name in named
        }
        #: Whom they know, and how.
        self.knows = dict(
            re.findall(r"^- (.+?) \(([^()]*)\): ", section("PEOPLE YOU KNOW"), re.MULTILINE)
        )
        #: What people have told them lately, latest first.
        lately = section("WHAT YOU'VE BEEN UP TO LATELY")
        self.heard = [
            (who, said)
            for row in reversed(lately.splitlines())
            for who, line in re.findall(r"([A-Z][\w’-]+(?: [A-Z][\w’-]+)?): “([^”]+)”", row)
            if who != "You"
            for said in [_OPENERS.sub("", line, count=1)]
        ]
        self.options = line("The options on the table").rstrip(".").split(", ")
        self.leaning = line("Leaning").partition(" (")[0]
        self.why = line("Why")
        # "“...” That was Maria.": the words their latest reason rests on.
        for said, who in re.findall(r"“([^”]+)” That was ([^.]+)\.", self.why)[:1]:
            self.heard.insert(0, (who, said))
        self.undecided = self.leaning in ("", self.options[-1])
        self.can_vote = "You cannot vote in this." not in prompt
        self.age, self.work = line("Age"), line("Work")
        self.home, self.town = line("Home"), line("Town")
        # Somebody who never says "don't" is not going to start with a visitor.
        spoken = " ".join([*self.lines, *(x for way in self.ways.values() for x in way)])
        self.spells_it_out = bool(self.ways) and not re.search(r"n’t\b|I’m\b|it’s\b", spoken)

    def named_in(self, asked: str) -> str | None:
        """Somebody they know, if the question is about them."""
        for name in self.knows:
            if any(re.search(rf"\b{re.escape(n)}\b", asked) for n in also_called(name)):
                return name
        return None

    def told_by(self, name: str) -> str:
        return next((said for who, said in self.heard if who == known_as(name)), "")

    def job(self) -> str:
        """ "I own La Finca Restaurant", or just "Painter and barista"."""
        work = self.work.partition(";")[0].strip()
        # "Nurse (Carmen), manager (Alejandro)": whichever of them is speaking.
        shared = re.findall(r"([^()]+?) \((\w+)\)(?:, |$)", work)
        if len(shared) > 1:
            work = shared[0][0]
        work = re.sub(r"\s*\([^()]*\)", "", work).strip(" ,")
        owns = re.match(r"Owner, (.+)", work)
        return f"I own {owns.group(1)}." if owns else f"{work}."

    def children(self) -> str:
        """ "Three. Nineteen, sixteen and twelve." from the note on their home."""
        if re.search(r"\bno (?:kids|children)", self.home):
            return "No. Not yet, anyway." if "yet" in self.home else "No kids."
        found = re.search(
            r"(\d+|one|two|three|four|five) (?:(adult|grown) )?(?:kids?|child(?:ren)?|teenagers)\b"
            r"(?: \(([\d, ]+)\)|, (\d+ and \d+))?",
            self.home,
            re.IGNORECASE,
        )
        if found is None:
            grown = re.search(r"grown|adult child|son|daughter", self.home, re.IGNORECASE)
            one = "parent of one" in self.home
            return "Just the one." if one else "Yes, all grown." if grown else "No, not me."
        many, grown, ages, both = found.groups()
        count = in_words(int(many)) if many.isdigit() else many.lower()
        listed = [in_words(int(n)) for n in re.findall(r"\d+", ages or both or "")]
        said = f"{count.capitalize()}."
        if grown:
            return f"{said} All grown."
        if len(listed) > 1:
            said += f" {', '.join(listed[:-1])} and {listed[-1]}.".capitalize()
        return re.sub(r"(?<=\. )[a-z]", lambda m: m.group().upper(), said)


_SPELLED_OUT = (
    (re.compile(r"\bcan’t\b"), "cannot"),
    (re.compile(r"\bwon’t\b"), "will not"),
    (re.compile(r"n’t\b"), " not"),
    (re.compile(r"\bI’m\b"), "I am"),
    (re.compile(r"’re\b"), " are"),
    (re.compile(r"’ve\b"), " have"),
    (re.compile(r"’ll\b"), " will"),
    (re.compile(r"’d\b"), " would"),
    (re.compile(r"\b([Ii]t|[Tt]hat|[Tt]here|[Ww]ho)’s\b"), r"\1 is"),
)


def _spelled_out(text: str) -> str:
    for short, long in _SPELLED_OUT:
        text = short.sub(long, text)
    return text


def _asked(message: str) -> tuple[str, str]:
    """(everything said before, what has just been said) to the resident."""
    before, marker, rest = message.rpartition('says: "')
    return (before, rest.rpartition('"\n')[0]) if marker else ("", message)


# ── Answering ──────────────────────────────────────────────────


def reply(system_prompt: str, message: str, concerns: list[str], seed: int) -> str:
    """What this resident says to what they have just been told or asked."""
    if message.startswith(_VISITOR):
        return _visitor_asks(message, _matters(concerns))
    before, asked = _asked(message)
    return _Answer(_Resident(system_prompt), concerns, before, seed).to(asked)


def _matters(concerns: list[str]) -> list[str]:
    """What matters to them, what is short enough to drop into a sentence first."""
    said = [x for x in map(subject, concerns) if x] or ["how this town is doing"]
    return sorted(said, key=lambda x: len(x) > 45 or x.startswith(("whether", "how ")))


class _Answer:
    def __init__(self, them: _Resident, concerns: list[str], before: str, seed: int) -> None:
        self.them, self.concerns, self.before, self.seed = them, concerns, before, seed
        self.matters, self.ear = _matters(concerns), _Ear()

    # ── Finding the words ────────────────────────────────────────

    def pick(self, lines, **slots: str) -> str:
        """One of these, and not one they have already said."""
        it = slots.pop("it", self.matters[0])
        slots |= {"it": it, "It": it[:1].upper() + it[1:], "aside": self.way("small_talk")}
        said = [typeset(x.format(**slots)).strip() for x in lines]
        said = [_spelled_out(x) if self.them.spells_it_out else x for x in said]
        left = [x for x in said if x not in self.before] or said
        return left[self.seed % len(left)]

    def way(self, moment: str, *otherwise: str) -> str:
        """What they say at such a moment, if anything."""
        lines = self.them.ways.get(moment, [])
        left = [x for x in lines if x not in self.before]
        if left:
            return left[self.seed % len(left)]
        return self.pick(otherwise) if otherwise else ""

    def own(self, *about: str) -> str:
        """Something of their own on the subject, the closest there is."""
        close = {
            said: sum(self.ear.near(a, said) + self.ear.near(a, what) for a in about)
            for said, what in self.them.lines.items()
            if said not in self.before
        }
        most = max(close.values(), default=0)
        best = [said for said, n in close.items() if n == most] if most else []
        return best[self.seed % len(best)] if best else ""

    def anything(self) -> str:
        """Whatever they have not said yet."""
        return next((x for x in self.them.lines if x not in self.before), "")

    # ── What kind of question it was ─────────────────────────────

    def to(self, asked: str) -> str:
        manner = tone(asked)
        if manner == "hostile":
            again = any(line in self.before for line in self.them.ways.get("snap", _INSULTED))
            return self.way("storm_off" if again else "snap", *_INSULTED)
        if _SAYS_SORRY.search(asked) and not _ASKS_SOMETHING.search(asked):
            return self.way("accept", *_FORGIVEN)
        if _ASKS_IF_REAL.search(asked):
            return self.pick(_NOT_REAL)
        if manner == "challenging":
            return self._stands_up_for_it(asked)
        if _ASKS_WHAT_IT_IS_ABOUT.search(asked):
            return self._what_it_is_about()
        return (
            self._in_passing(asked)
            or self._about_their_life(asked)
            or self._about_the_vote(asked)
            or self._about_people(asked)
            or self._on_the_subject(asked)
            or self._small_talk(asked)
        )

    def _stands_up_for_it(self, asked: str) -> str:
        """Told that they are wrong: they say so once more, or stay put."""
        subject_now = asked if self.own(asked) else self._last_said()
        point = self.own(subject_now) if subject_now else ""
        if point and not _any(r"disagree|don['’]?t agree").search(asked):
            return f"{self.way('disagree')} {point}".strip()
        return self.way("hold", "I’m still where I was.")

    def _in_passing(self, asked: str) -> str:
        """The things people say that are not about anything."""

        def only(said: re.Pattern[str], more: int = 2) -> bool:
            """This, and next to nothing else."""
            rest = re.findall(r"[a-z']+", said.sub(" ", asked.lower()))
            return bool(said.search(asked) and len(rest) <= more and not _words(" ".join(rest)))

        if only(_SAYS_HELLO):
            return self.pick(_HELLO)
        if only(_SAYS_GOODBYE):
            return self.way("part", "Take care.")
        if _SAYS_THANKS.search(asked) and not _ASKS_SOMETHING.search(asked):
            return self.pick(_THANKED)
        if only(_ASKS_BACK):
            return self._where_they_stand(asked)
        if only(_ASKS_FOR_MORE):
            return self._goes_on() or self.way("stuck", *_STUCK)
        if only(_SAYS_NO, 1):
            return self.way("kind", "Fair enough.")
        if only(_SAYS_YES, 1):
            return self.way("sound_out", "What do you think?")
        return ""

    def _last_said(self) -> str:
        """What they said last, or were asked last if that was about nothing."""
        lines = [x.partition(": ") for x in self.before.splitlines()[1:]]
        return next((said for _, mark, said in reversed(lines) if mark and _words(said)), "")

    def _goes_on(self) -> str:
        """More on what they were just saying, or the next thing they would have
        got around to."""
        last, lines = self._last_said(), self.them.lines
        about = next((what for said, what in lines.items() if said in last), "")
        same = [x for x, what in lines.items() if what == about != "" and x not in self.before]
        return same[0] if same else self.own(last) or self.anything()

    def _about_their_life(self, asked: str) -> str:
        them = self.them
        if _ASKS_AGE.search(asked) and them.age:
            return self.pick(_AGE, age=in_words(int(them.age)).capitalize())
        if _ASKS_KIDS.search(asked) and them.home and not self.own(asked):
            return them.children()
        if _ASKS_MARRIED.search(asked) and them.home:
            return self.pick(
                next(x for kind, x in _AT_HOME if _any(f"{kind}\\w*").match(them.home) or not kind)
            )
        if _ASKS_WORK.search(asked) and them.work:
            return f"{them.job()} {self.way('small_talk')}".strip()
        if _ASKS_HOME.search(asked) and them.town:
            return f"Right here in {them.town}. {self.way('small_talk')}".strip()
        if _ASKS_IF_THEY_LIKE_IT.search(asked):
            return self.pick(_LIKES_IT)
        return ""

    def _what_it_is_about(self) -> str:
        """Every choice there is, in the order the scenario has them, and then
        a word of their own."""
        *some, last = self.them.options[:-1]
        options = f"{', '.join(some)} or {last}" if some else last
        return f"{self.pick(_THE_OPTIONS, options=options)} {self.own(self.matters[0])}".strip()

    def _about_the_vote(self, asked: str) -> str:
        them = self.them
        if _ASKS_WHO_MOVED_THEM.search(asked):
            who, said = next(iter(them.heard), ("", ""))
            return self.pick(_CAME_CLOSE, who=who, said=said) if said else self.pick(_NOBODY_YET)
        if _any(r"should i").search(asked):
            return self.pick(_ADVICE)
        if _ASKS_ABOUT_VOTING.search(asked) and not them.can_vote:
            return f"{self.pick(_CANNOT_VOTE)} {self.own(self.matters[0])}".strip()
        named = [o for o in them.options[:-1] if o and o.lower() in asked.lower()]
        if _ASKS_WHERE_THEY_STAND.search(asked) or them.leaning in named:
            return self._where_they_stand(asked)
        return self.own(asked) or self._where_they_stand(asked) if named else ""

    def _where_they_stand(self, asked: str) -> str:
        them = self.them
        if _ASKS_WHAT_WOULD.search(asked):
            return self.pick(_NOT_SETTLED if them.undecided else _WOULD_TAKE)
        if them.undecided:
            return self.way("wavering", *_NOT_SETTLED)
        # A neighbor's reason is a sentence; a voice's is a page of a diary.
        why = them.why if 0 < len(them.why) <= _A_SENTENCE else self.own(self.matters[0])
        why = why or self.anything()
        return f"{self.pick(_STANDS, leaning=them.leaning)} {why}".strip()

    def _about_people(self, asked: str) -> str:
        them = self.them
        if name := them.named_in(asked):
            who, said = known_as(name), them.told_by(name)
            answer = _KNOWS.get(them.knows[name].lower(), _KNOWS_THEM)
            lately = self.pick(("Last time we talked, it was “{said}”",), said=said) if said else ""
            return f"{self.pick((answer,), who=who)} {lately}".strip()
        if stranger := _ASKS_IF_THEY_KNOW.search(asked):
            return self.pick(_NO_SUCH_PERSON, who=stranger.group(1))
        first = next(iter(them.knows), "")
        if _ASKS_ABOUT_OTHERS.search(asked):
            who, said = next(iter(them.heard), ("", ""))
            if said:
                return self.pick(_ONE_OF_THEM, who=who, said=said)
            return self.pick(_ASK_THEM, who=known_as(first)) if first else self.pick(_EVERY_DOOR)
        if _ASKS_WHOM_THEY_TRUST.search(asked) and first:
            return self.pick(_TRUSTED, who=known_as(first))
        return ""

    def _on_the_subject(self, asked: str) -> str:
        """Something they care about, in their own words when they have some."""
        note = max(self.concerns, key=lambda c: self.ear.near(asked, c), default="")
        if note and self.ear.near(asked, note):
            return self.own(asked, note) or self.pick(_ABOUT_THAT)
        if line := self.own(asked):
            return line
        if _ASKS_WHAT_MATTERS.search(asked):
            first = next((c for c in self.concerns if subject(c)), self.matters[0])
            it = subject(first) or self.matters[0]
            return self.own(first) or self.pick(_FIRST_OF_ALL, it=it)
        return ""

    def _small_talk(self, asked: str) -> str:
        if _ASKS_WHERE_TO_EAT.search(asked):
            place = re.search(
                r"^Owner, ((?:[^,(]* )?(?:[Rr]estaurant|Diner|Slice House))", self.them.work
            )
            if place:
                return self.pick(_THEIR_PLACE, place=place.group(1))
            return self.pick(_SOMEWHERE_TO_EAT)
        if _ASKS_FOR_NOTHING_MUCH.search(asked) and (aside := self.way("small_talk")):
            return aside
        if _ASKS_ADVICE.search(asked):
            return self.pick(_ADVICE)
        if _ASKS_SOMETHING.search(asked):
            return self.way("stuck", *_STUCK)
        return self.way("listen", "That’s worth knowing.")


def _visitor_asks(message: str, matters: list[str]) -> str:
    """The other side, when a visitor lets their character do the talking: what
    is on their own mind first, then what is on the resident's."""
    first, *others = (it[:1].upper() + it[1:] for it in matters)
    questions = (
        typeset(f"{first}. That’s what I keep thinking about. What’s it like for you?"),
        *(typeset(f"{it}, then. Where are you on that?") for it in others[:1]),
        "What matters most to you in all this?",
        "What would help you decide?",
        "Who do you talk to about it?",
    )
    return next((q for q in questions if q not in message), questions[-1])


# ── How it came across ─────────────────────────────────────────

_TONES = (
    (
        "hostile",
        _any(
            r"you(?:['’]?re| are)? (?:an? |so |such an? |all |just |still |really )*"
            r"(?:idiots?|stupid|morons?|dumb|liars?|fools?)|shut up|hate you|get lost|go to hell"
        ),
    ),
    # Only what is said to them: "what's wrong with the bridge?" is a fair question.
    (
        "challenging",
        _any(
            r"you(?:['’]?re| are)(?: (?:all|just|quite|so))* wrong|"
            r"you(?:['’]?ve)? (?:got|have) (?:it|that|this)(?: all)? wrong|"
            r"nonsense|disagree|don['’]?t agree|(?:not|isn['’]?t) true|prove it|"
            r"(?:stupid|dumb|ridiculous|terrible) (?:reason|answer|thing to say)|you people|"
            r"no idea what you['’]?(?:re| are) talking about|"
            r"don['’]?t know what you['’]?(?:re| are) talking about"
        ),
    ),
    ("agreeable", _any(r"agree|thanks?|thank you|sorry|good point|makes sense|well said")),
)


def tone(said: str) -> str:
    """How a visitor's words come across. Most people are only curious."""
    quoted = re.search(r'They said: "(.*)"\nYou replied:', said, re.DOTALL)
    text = quoted.group(1) if quoted else said
    return next((name for name, words in _TONES if words.search(text)), "curious")
