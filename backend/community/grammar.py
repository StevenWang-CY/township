"""
How the neighbors talk.

The engine decides what a turn does (``simulation/exchange.py``) and which
argument it carries; the argument's own words come from the scenario. What is
here is the rest of an ordinary conversation: the few words before a point,
the ways of having no answer, of staying put, of falling out and making up.
Nothing in this file names an option, a town or an issue.

What a line may depend on is the moment, called a cue here:

* what has just been said: a question (``asked``), something nobody jokes about
  (``heavy``), small talk (``banter``), a follow-up (``pressed``), word that
  somebody was right (``owned``), or, a moment ago and by the speaker, the
  very opposite (``torn``);
* how well two people know each other: they have never talked (``strangers``),
  or they often do (``again``);
* the hour and the weather;
* the speaker's manner, one of ``MANNERS``. It is drawn by lot, so it says
  nothing about anyone's name, age, origin or job.

Written voices never use these lines. They have their own (``says`` in the
persona file), and where they have none they keep quiet and nod.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from dataclasses import dataclass, field

#: Few words; kind ones; a straight face; no time.
MANNERS = ("plain", "warm", "dry", "brisk")

#: Said about the funeral, the pill nobody can pay for, the man who was taken.
#: Nobody is clever right after.
HEAVY = re.compile(
    r"\b(?:afraid|scared|buried|funeral|died|dies|dying|killed|cancer|widow(?:ed)?|fever|hurt|"
    r"heart attack|stroke|emergency room|ER|busted|patients?|pills?|prescription|meanness|"
    r"pray(?:ed|ing)? for|send me back|stopped talking|stops sleeping|comes home quiet|"
    r"knock (?:on|at) (?:the|a) door|(?:come|came|answer(?:ing)?) (?:to )?the door|"
    r"(?:don|won)[’']t see a (?:doctor|pediatrician)|didn[’']t come|her own plate|"
    r"who[’']ll be home|empties the street|empty places|took a (?:man|woman)|"
    r"lost the (?:farm|house)|goes down hard)\b"
)


@dataclass(frozen=True)
class Move:
    """One kind of turn: how it sounds from across the street, and its words.

    ``leads`` come before an argument's own line; ``lines`` stand alone. A slot
    with nothing to put in it rules its line out."""

    sentiment: str
    gesture: str
    leads: tuple[str, ...] = ()
    lines: tuple[str, ...] = ()
    #: Leads for when the speaker goes on to another subject.
    elsewhere: tuple[str, ...] = ()
    #: Cue -> what is said in place of the above. The first that applies.
    instead: dict[str, tuple[str, ...]] = field(default_factory=dict)
    #: Cue -> what may be said as well.
    also: dict[str, tuple[str, ...]] = field(default_factory=dict)
    #: The persona moment that covers this move for a voice.
    moment: str | None = None

    def every(self) -> Iterator[str]:
        """Every line there is for this move."""
        yield from (*self.leads, *self.lines, *self.elsewhere)
        for pool in (*self.instead.values(), *self.also.values()):
            yield from pool


MOVES: dict[str, Move] = {
    # ── Putting a point ──────────────────────────────────────────────────
    "raise": Move(
        "neutral",
        "none",
        leads=(
            "You got a minute, {first}?",
            "I was saying this at home last night.",
            "Here’s the part I can’t get past.",
            "I keep coming back to this.",
            "You know what gets me, {first}?",
            "I’ve been wanting to say this to somebody.",
        ),
        instead={
            "strangers": (
                "It’s {first}, isn’t it?",
                "I don’t think we’ve ever really talked, {first}.",
                "{hello}. We keep passing each other.",
                "I’ve seen you around, {first}.",
                "{hello}, {first}. I always wave and never stop.",
                "We nod at each other every day. I figured it was time.",
                "{first}, right? I’ve got to say this to somebody.",
                "You don’t know me, so I’ll be quick.",
            ),
        },
        also={
            "plain": ("I’ll just say it.", "I don’t usually bring this up."),
            "warm": (
                "I was hoping I’d run into you, {first}.",
                "Can I tell you something, {first}?",
                "I’m glad it’s you.",
            ),
            "dry": (
                "Tell me I’m wrong.",
                "Don’t get me started. Too late.",
                "I said this to my sister and she hung up on me.",
            ),
            "brisk": ("Quick thing.", "Listen to me a second.", "One thing and I’ll let you go."),
            "again": (
                "Me again.",
                "{first}. Good, it’s you.",
                "You’re going to be sick of me.",
                "I thought of something after you left.",
            ),
        },
    ),
    "carry": Move(
        "neutral",
        "point",
        leads=(
            "I was over in {place} the other day.",
            "They’ve got a line for it in {place}.",
            "You know what they’re saying in {place}?",
            "I heard this one in {place}.",
            "In {place} they don’t talk about anything else.",
            "Somebody in {place} put it to me like this.",
            "I brought one back from {place}.",
        ),
    ),
    "wonder": Move(
        "neutral",
        "shrug",
        # Before the argument's own question (``ask`` in the scenario) ...
        leads=(
            "Can I ask you something, {first}?",
            "I can’t settle it.",
            "You’d know, {first}.",
            "Somebody asked me this and I just nodded.",
            "I’ve asked three people and got four answers.",
            "Help me with this one.",
        ),
        # ... or the whole of it, where nobody has written one.
        lines=(
            "“{short}.” What do you make of that, {first}?",
            "I can’t settle it. “{short}.” Does it matter as much as they say?",
            "What would you say to this one? “{short}.”",
            "People keep bringing it up. “{short}.” Should I care?",
        ),
        instead={
            # They have just been asked where they stand.
            "asked": (
                "I wish I knew.",
                "I keep changing my mind.",
                "Don’t laugh. I don’t know yet.",
                "I could go either way.",
                "I’m stuck, is the truth.",
                "I was going to ask you the same.",
            ),
            "strangers": (
                "It’s {first}, isn’t it? Mind if I ask you something?",
                "We’ve never talked, so you can be honest.",
                "{hello}. Can I ask you something?",
                "{first}, right? You’ve got an honest face.",
                "I’m asking people I don’t know. It’s easier.",
                "We nod at each other every day. Can I ask you something?",
            ),
        },
        also={
            "plain": ("I don’t know what to think.", "I’ve got a question."),
            "warm": ("I trust you, so tell me.", "You’re good at this, {first}."),
            "dry": (
                "I looked it up, and now I know less.",
                "Everybody’s so sure. It must be nice.",
            ),
            "brisk": ("Set me straight on this.", "One thing before you go."),
            "again": ("Another one for you, {first}.", "You got me thinking the other day."),
        },
        moment="ask",
    ),
    "tell": Move(
        "neutral",
        "none",
        leads=(
            "Since you ask.",
            "Well, for one thing.",
            "Here’s how I see it.",
            "I’ll give you the short version.",
            "You want to know what does it for me?",
            "I can only tell you what I think.",
        ),
        instead={
            "torn": (
                "Then again.",
                "I can argue it the other way, too.",
                "And then somebody tells me this.",
            ),
            "pressed": (
                "Here’s what I mean.",
                "Look at it this way.",
                "All right, then.",
                "Well, think about it.",
                "I’ll put it another way.",
            ),
        },
        also={
            "plain": ("The way I see it.", "I’ll tell you."),
            "warm": ("I’m glad you asked.", "All right. Sit down a second."),
            "dry": ("How long have you got?", "You asked for it."),
            "brisk": ("Simple.", "One thing."),
        },
    ),
    "tell_why": Move(
        "neutral",
        "nod",
        leads=(
            "It was something {who} said.",
            "{who} put it to me plainly.",
            "Blame {who}.",
            "I got talking with {who}.",
            "I can’t get past what {who} told me.",
            "I was fine until I ran into {who}.",
            "You know {who}? That’s who.",
        ),
    ),
    # ── Asking ───────────────────────────────────────────────────────────
    "seek_out": Move("neutral", "none", lines=()),
    "ask_why": Move(
        "neutral",
        "none",
        lines=(
            "I hear you’ve changed your mind. What did it?",
            "Word gets around, {first}. What turned you?",
            "I’m not going to argue. I just want to know why.",
            "They told me at the counter and I didn’t believe them. What happened?",
            "So what was it, {first}? Everybody’s guessing.",
            "Did somebody get to you, or did you get there on your own?",
        ),
        also={
            "plain": ("You changed your mind. How come?",),
            "warm": ("Tell me what happened, {first}. I’d really like to know.",),
            "dry": (
                "You, of all people. What happened?",
                "I had money on you never budging. What did it?",
            ),
            "brisk": ("I heard. Why?",),
            "again": ("Last I knew, you were somewhere else on this. What changed?",),
        },
        moment="curious",
    ),
    "sound_out": Move(
        "neutral",
        "none",
        lines=(
            "Where have you come down on all this, {first}?",
            "I’ve been meaning to ask you. What do you make of it all?",
            "What are you telling people, {first}?",
            "I’d like to hear how you see it.",
            "Everybody’s told me what they think except you.",
            "If it was tomorrow, what would you do?",
        ),
        instead={
            "strangers": (
                "We’ve never talked about it, you and me. Where are you on all this?",
                "It’s {first}, isn’t it? What do you make of it all?",
                "{hello}. I’m asking everybody. What do you think?",
                "You keep quiet about all this. I notice that.",
                "I don’t think I’ve ever asked you. Where do you stand?",
                "{first}, right? I’m going around asking. What do you think?",
            ),
        },
        also={
            "plain": ("What do you think, {first}?",),
            "warm": ("How are you feeling about it all, {first}?",),
            "dry": ("I know what I think, and I’m tired of it. What do you think?",),
            "brisk": ("So? What’s it going to be?",),
            "again": ("You still where you were, {first}?",),
        },
        moment="sound_out",
    ),
    "ask": Move(
        "neutral",
        "shrug",
        lines=(
            "How so?",
            "Why’s that?",
            "What makes you so sure?",
            "Is that true, or is that a flyer?",
            "And that’s what does it for you?",
            "How do you know that?",
        ),
        instead={"heavy": ("Is it that bad?", "You’ve seen that yourself?", "You mean it?")},
        also={
            "plain": ("Go on.", "Why?"),
            "warm": ("Tell me more about that, {first}.", "What makes you say so?"),
            "dry": ("Says who? I’m only asking.", "Would you bet lunch on that?"),
            "brisk": ("Since when?", "Okay. And?"),
        },
        moment="ask",
    ),
    "ask_for_help": Move(
        "neutral",
        "shrug",
        lines=(
            "{other} said this to me and I had nothing. “{said}” What would you say?",
            "What’s the answer to this one? “{said}” That’s {other}.",
            "You’d know this. {other} says, “{said}” Is there an answer to that?",
            "{other} got me good the other day. “{said}” I just stood there.",
            "I’ve been losing an argument with {other} in my head. “{said}”",
            "Help me out, {first}. {other} says, “{said}” What do I say?",
            "“{said}” That’s what {other} told me, and I’ve been chewing on it since.",
            "I need something better to say to {other}. “{said}”",
            "I got stuck talking to {other}, and I’m still stuck. What would you say?",
        ),
        instead={
            # It was their own question, and it is still open.
            "mine": (
                "I asked {other} this and we got nowhere. “{said}” What do you say?",
                "You tell me, {first}. “{said}” {other} couldn’t settle it for me.",
                "“{said}” I asked {other}, and I’m still not sure.",
            ),
        },
        moment="seek",
    ),
    # ── Agreeing ─────────────────────────────────────────────────────────
    "add": Move(
        "positive",
        "nod",
        leads=(
            "Same here.",
            "Don’t I know it.",
            "You’re not the only one.",
            "That’s right.",
            "You said it.",
            "I’m with you.",
        ),
        elsewhere=(
            "That, and this.",
            "And that’s before you get to the rest.",
            "And another thing.",
            "It’s not only that.",
            "You know what else?",
            "That’s one. Here’s another.",
            "And while you’re at it.",
            "I’d put this right next to it.",
            "That’s on my list, too. So is this.",
            "And here I was, mad about something else.",
            "It’s all one thing, if you ask me.",
            "I’ll see that and raise you this.",
            "That goes with the other thing that keeps me up.",
        ),
        instead={
            "heavy": (
                "I know. I know it.",
                "I think about that, too.",
                "It isn’t right.",
                "I know.",
            ),
            "asked": (
                "I’d like to know that, too.",
                "That’s what I keep asking.",
                "Don’t get me going.",
                "Good question.",
                "Right?",
            ),
        },
        also={
            "plain": ("Right.", "True."),
            "warm": ("Oh, {first}, I know.", "It’s the same at our place."),
            "dry": ("Welcome to the club.", "That makes two of us, and we should get jackets."),
            "brisk": ("Exactly.", "Tell me about it."),
        },
        moment="agree",
    ),
    "agree": Move(
        "positive",
        "nod",
        lines=(
            "That’s it exactly.",
            "You’ll get no argument from me.",
            "I’ve been saying it for a year.",
            "Somebody had to say it.",
            "That’s the whole thing, isn’t it?",
            "I said the same at breakfast.",
            "You took the words out of my mouth.",
            "I was about to say that.",
            "That’s what I told my brother.",
            "That’s just it.",
            "That’s been on my mind, too.",
            "I couldn’t have said it better.",
            "You and everybody else I’ve talked to.",
        ),
        instead={
            "heavy": (
                "I know. I know it.",
                "I think about that at night.",
                "It shouldn’t be like that.",
                "There’s nothing I can add to that.",
                "Nobody should have to live like that.",
                "I don’t even like saying it out loud.",
                "That’s the part that gets me.",
            ),
            # Whoever is on their side is not asking to be told.
            "asked": (
                "Don’t get me going.",
                "Right? Thank you.",
                "That’s the question, isn’t it?",
                "I’ve been asking that for years.",
                "Nobody ever has an answer for that.",
                "You and me both.",
                "I’d like to hear somebody answer that.",
                "That’s what I want to know.",
            ),
        },
        also={
            "plain": (
                "Yep.",
                "That’s right.",
                "True.",
                "I think so, too.",
                "That’s how I see it.",
                "No question.",
            ),
            "warm": (
                "I said that to my sister on the phone Sunday.",
                "Oh, I’m so glad it’s not only me.",
                "You and me both, {first}.",
                "That’s just what we say at home.",
                "I’m glad somebody said it.",
                "My mother would’ve liked you.",
            ),
            "dry": (
                "Preaching to the choir, {first}.",
                "Say it louder. They’re by the window.",
                "Careful. We’re agreeing.",
                "Stop. People will think we rehearsed.",
                "I’d put that on a mug.",
                "Well, there goes my argument.",
            ),
            "brisk": (
                "No kidding.",
                "Thank you. Finally.",
                "You don’t have to sell me.",
                "That’s all there is to it.",
                "Yes. Moving on.",
                "Exactly.",
            ),
        },
        moment="agree",
    ),
    "supply": Move(
        "positive",
        "point",
        leads=(
            "Easy.",
            "Here’s what I tell people.",
            "Start with this.",
            "There’s an answer to that.",
            "Tell {other} this from me.",
            "Next time, say this.",
            "Try this one on {other}.",
        ),
    ),
    # ── Answering back ───────────────────────────────────────────────────
    "counter": Move(
        "negative",
        "shake_head",
        leads=(
            "Maybe so.",
            "Hold on, though.",
            "That’s only half of it.",
            "I’d be careful with that.",
            "I don’t see it that way.",
            "Now wait a minute.",
            "You’re leaving something out.",
        ),
        instead={
            "heavy": (
                "I know. I’m not making light of it.",
                "That’s hard, and I won’t say it isn’t.",
                "I hear you, {first}. I do.",
                "I believe you. I just can’t stop there.",
            ),
            "asked": (
                "I’ve asked myself that.",
                "Fair question.",
                "I’ll answer you with another one.",
                "I can’t tell you that. I can tell you this.",
            ),
        },
        also={
            "plain": ("I don’t think so.", "I look at it different."),
            "warm": ("I like you, {first}, but listen.", "I hear you. I just worry about this."),
            "dry": ("That sounded good right up to the end.", "And yet."),
            "brisk": ("No.", "Sure. But."),
        },
        moment="disagree",
    ),
    "weigh": Move(
        "neutral",
        "shrug",
        leads=(
            "I won’t argue with that. Something else keeps me up.",
            "You’re not wrong. It just isn’t first for me.",
            "True enough. I’ve got my own list.",
            "I’ll give you that one. Here’s mine.",
            "I believe you. This weighs more with me.",
            "Fair. I keep coming back to something else.",
            "You’re right about that. It’s second on my list.",
        ),
        instead={
            "asked": (
                "I couldn’t tell you. What I think about is this.",
                "Maybe so. That isn’t what keeps me up.",
                "I’ll leave that one to you. This is mine.",
                "I don’t know. I’ve got my own list.",
            ),
        },
        moment="concede",
    ),
    "doubt": Move(
        "neutral",
        "shrug",
        leads=(
            "I don’t know, though.",
            "See, then somebody tells me this.",
            "I heard different.",
            "That’s what I can’t square.",
            "And then there’s the other side of it.",
            "I want to believe that.",
            "Maybe. Here’s what stops me.",
        ),
        instead={
            "heavy": ("I know. And then I think of this.", "That’s hard to hear. I still wonder.")
        },
        moment="disagree",
    ),
    "answer": Move(
        "neutral",
        "point",
        leads=(
            "Even so.",
            "I thought about that.",
            "I know. And still.",
            "Okay, but look at it this way.",
            "I knew you’d say that.",
            "I used to say that.",
            "That’s fair, and it isn’t the end of it.",
        ),
        instead={"heavy": ("I know. And still.", "I don’t forget that. But.")},
        moment="disagree",
    ),
    "chime_in": Move(
        "neutral",
        "point",
        leads=(
            "If I can put a word in.",
            "I couldn’t help hearing.",
            "Since we’re on it.",
            "Can I say something?",
            "You’re both leaving something out.",
            "I’ll be quick.",
            "Don’t mind me, but.",
            "I’ve been standing here biting my tongue.",
        ),
        instead={"heavy": ("Can I say something?", "I’ve been listening. Here’s all I’ll say.")},
    ),
    "come_back": Move(
        "neutral",
        "point",
        leads=(
            "You told me, “{said}” I’ve thought about it.",
            "“{said}” That’s what you said. I’ve got an answer now.",
            "I went home with what you said. “{said}” Well.",
            "“{said}” You said that, and I looked into it.",
            "About the other day.",
            "I owe you an answer.",
            "You had me stuck, {first}. Not any more.",
            "I’ve got one for you now.",
        ),
        moment="return",
    ),
    # ── Where it leaves people ───────────────────────────────────────────
    "hold": Move(
        "neutral",
        "shake_head",
        lines=(
            "I heard you, {first}. I’m still where I was.",
            "We can like each other and vote different.",
            "We’re not going to settle it standing here.",
            "Then we disagree, and I’ll still see you tomorrow.",
            "I’ll think about it. I won’t promise more than that.",
            "I’ve listened. That isn’t the same as agreeing.",
            "You may be right. I’m voting how I’m voting.",
        ),
        instead={
            "heavy": (
                "I won’t argue with that one. I still see it the way I see it.",
                "That’s hard to hear, and I haven’t moved.",
                "I know. I’m still where I was.",
                "I take that seriously, {first}. It doesn’t settle it for me.",
            ),
            "asked": (
                "I couldn’t tell you. It doesn’t change my mind.",
                "I don’t know. I’m still where I was.",
                "Good question. I’m not moving, but good question.",
                "I’d like to know that myself. I haven’t moved.",
                "If I find out, I’ll tell you. I’m staying where I am.",
                "You’ve got me there, and I’m still not budging.",
            ),
        },
        also={
            "plain": (
                "I don’t think so. But all right.",
                "No. I’m staying put.",
                "Maybe. I still think what I think.",
                "We see it different. That’s all.",
            ),
            "warm": (
                "You make it sound good, {first}. I’m still me.",
                "Let’s not let it get between us.",
                "I’d rather disagree with you than agree with most people.",
                "I like that you care about it. I haven’t moved.",
            ),
            "dry": (
                "You almost had me.",
                "My own mother couldn’t change my mind, and she cooked.",
                "We’ve both said it better than the flyers did. I’m where I was.",
                "That was a good one. I’m keeping my vote and stealing your line.",
            ),
            "brisk": (
                "Nope. Good try, though.",
                "We’d be here all day. No.",
                "You’ve got yours. I’ve got mine.",
                "I’m not going around again. I’m where I was.",
            ),
            "again": (
                "We’ve been over this, you and me.",
                "Same answer as last time, {first}.",
                "You know what I’m going to say.",
            ),
        },
        moment="hold",
    ),
    "no_answer": Move(
        "neutral",
        "shrug",
        lines=(
            "I don’t have an answer for that one.",
            "You’ve got me there. Give me a day or two.",
            "Huh. Nobody’s put it to me like that.",
            "Let me get back to you on that.",
            "I’d want to look that up before I opened my mouth.",
            "I should have something to say to that, and I don’t.",
        ),
        instead={
            "heavy": (
                "I don’t know what to say to that.",
                "I don’t have anything to put up against that.",
                "I’m not going to argue with that.",
            ),
            "asked": (
                "I don’t know. I was hoping you did.",
                "I’d want to look that up before I opened my mouth.",
                "I’d only be guessing.",
                "I should know that, and I don’t.",
                "I never thought to ask.",
                "You’ve got me there. Give me a day or two.",
            ),
        },
        also={
            "plain": ("I don’t know.", "I’ve got nothing."),
            "warm": ("I wish I knew what to tell you, {first}.",),
            "dry": ("Well. That shut me up.", "I had a whole speech, and it’s gone."),
            "brisk": ("No idea.", "Can’t help you there."),
        },
        moment="stuck",
    ),
    "leave_it": Move(
        "positive",
        "nod",
        lines=(
            "Take your time.",
            "No hurry. It isn’t going anywhere.",
            "It bothers me, too.",
            "That’s honest, anyway.",
            "It’ll keep.",
            "I’ve been stuck on it for a week myself.",
        ),
        also={
            "plain": ("That’s all right.", "Okay."),
            "warm": ("Don’t lose sleep over it, {first}.", "You don’t owe me one."),
            "dry": ("Put it on the list with the others.", "Nobody’s grading us."),
            "brisk": ("Fine. You know where to find me.", "Let me know."),
        },
        moment="kind",
    ),
    "grant": Move(
        "neutral",
        "nod",
        lines=(
            "I hadn’t looked at it that way.",
            "That one’s going home with me.",
            "Now you’ve got me thinking.",
            "Nobody told me that part.",
            "That’s more than I got from the flyers.",
            "I’ll have to sleep on that.",
            "I’m not there yet. But I heard it.",
            "I’d want to hear the other side of that, too.",
        ),
        instead={
            "heavy": (
                "That’s going to stay with me.",
                "I don’t know what to say to that. I’ll carry it around a while.",
                "You don’t hear that and forget it.",
                "I think about that more than I let on.",
            ),
            "asked": (
                "I don’t know. That’s my whole trouble.",
                "I hadn’t thought to ask that.",
                "Now I want to know, too.",
                "That’s the kind of thing that keeps me undecided.",
                "I couldn’t tell you. I’ll have to find out.",
            ),
        },
        also={
            "plain": (
                "Huh. All right.",
                "I’ll think about it.",
                "That’s worth knowing.",
                "Maybe so.",
            ),
            "warm": (
                "I’m glad I asked you.",
                "That helps, {first}. It does.",
                "I’m going to talk it over at home.",
                "Thank you for not shouting it.",
            ),
            "dry": (
                "Great. Now I have to think.",
                "There goes my evening.",
                "I came out for milk.",
                "And I’d almost made up my mind.",
            ),
            "brisk": (
                "Okay. That I can use.",
                "Fine. I’ll look into it.",
                "All right, all right. I heard you.",
            ),
        },
        moment="listen",
    ),
    "take_note": Move(
        "positive",
        "nod",
        lines=(
            "That helps.",
            "I’m going to use that.",
            "I wish you’d been there.",
            "Good. I’ll try it and see.",
            "That’s better than what I came up with.",
            "Say it again, slower. I want to get it right.",
        ),
        instead={
            # They have been handed a question to give back.
            "asked": (
                "Let’s see {other} answer that one.",
                "I’m going to ask {other} exactly that.",
                "I’d like to see the look on {other}’s face.",
                "Now that’s what I should have said.",
            ),
        },
        also={
            "plain": ("Okay. Good.", "That’ll do."),
            "warm": ("See, that’s why I asked you.",),
            "dry": ("Where were you when I needed you?", "I’ll say I thought of it."),
            "brisk": ("That’s all I needed.",),
        },
        moment="listen",
    ),
    "own_up": Move(
        "positive",
        "nod",
        lines=(
            "“{said}” You told me that, and I couldn’t shake it. You were right.",
            "You said, “{said}” I’ve come around to it.",
            "I keep hearing you say it. “{said}” All right. You win.",
            "“{said}” That was you, {first}. I came around.",
            "I wanted you to hear it from me. “{said}” That’s what changed my mind.",
            "You said it a while back. “{said}” It took this long to land.",
            "You were right, {first}. I came around.",
            "Go ahead and say you told me so.",
        ),
        moment="own_up",
    ),
    "be_kind": Move(
        "positive",
        "nod",
        lines=(
            "I only said what I knew.",
            "It wasn’t about winning.",
            "Took me a while, too.",
            "That can’t have been easy to say.",
            "I’ve been wrong plenty. You get used to it.",
        ),
        also={
            "plain": ("That’s all right.", "Well. Thanks for telling me."),
            "warm": ("It takes something to say so, {first}.", "Oh, I don’t keep score."),
            "dry": ("I’m not going to gloat. Give me a second.", "Say it again, for the back row."),
            "brisk": ("We don’t have to make a thing of it.", "Fine by me."),
        },
        moment="kind",
    ),
    # ── Falling out and making up ────────────────────────────────────────
    "snap": Move(
        "negative",
        "point",
        lines=(
            "That isn’t what I said, and you know it.",
            "You’re not listening. You’re waiting.",
            "Easy for you to say.",
            "Don’t talk to me like I’m twelve.",
            "Have you ever once asked me a question?",
            "Do you hear yourself?",
            "You had that ready before I opened my mouth.",
            "I tell you how it is, and you tell me how it ought to be.",
        ),
        also={"again": ("You always do this.", "Every time, {first}. Every single time.")},
        moment="snap",
    ),
    "walk_off": Move(
        "negative",
        "none",
        lines=(
            "We’re done here, {first}.",
            "I’ve got somewhere to be.",
            "I’m not doing this today.",
            "Fine. Have it your way.",
            "I came out here for some air.",
            "Forget it.",
            "I’m going before I say something.",
        ),
        moment="storm_off",
    ),
    "make_peace": Move(
        "neutral",
        "none",
        lines=(
            "I was short with you. Coffee’s on me.",
            "I’ve been carrying that around for days, {first}.",
            "I didn’t like how we left it.",
            "I said more than I meant to.",
            "You and me are all right, aren’t we?",
            "I’d rather have you than be right.",
            "I was out of line, {first}. I’m sorry.",
            "Can we start over?",
        ),
        also={
            "plain": ("I’m sorry about the other day.",),
            "warm": ("I’ve missed you, you know that?",),
            "dry": ("I practiced this in the car, and it’s gone. I’m sorry.",),
            "brisk": ("I’ll say it fast. I’m sorry.",),
        },
        moment="mend",
    ),
    "accept": Move(
        "positive",
        "nod",
        lines=(
            "Forget it. We don’t have to talk about it.",
            "We’re fine, {first}.",
            "I said some things, too.",
            "I was about to come find you.",
            "It took two of us.",
        ),
        also={
            "plain": ("It’s done.",),
            "warm": ("Come here. It’s forgotten.",),
            "dry": ("Took you long enough.", "I’d already forgotten. Almost."),
            "brisk": ("Fine. We’re good.",),
        },
        moment="accept",
    ),
    "small_talk": Move("positive", "laugh", moment="small_talk"),
    "part": Move(
        "positive",
        "nod",
        lines=(
            "Good to see you, {first}.",
            "Take care, {first}.",
            "Well. Back to it.",
            "Say hi to everybody for me.",
            "I’ll let you go.",
            "I should get going.",
        ),
        instead={
            "heavy": (
                "Take care of yourself, {first}.",
                "Get home safe, {first}.",
                "You be careful.",
                "Say hello at home for me.",
                "All right, {first}. Go easy.",
            ),
            # They came to say somebody was right, and have said it.
            "owned": (
                "Well. I said it.",
                "That’s all I came to say.",
                "All right. I feel better.",
                "Don’t tell everybody.",
                "Okay. That wasn’t so bad.",
            ),
        },
        also={
            "plain": ("All right, then.", "See you."),
            "warm": ("You look after yourself, {first}.", "Don’t be a stranger."),
            "dry": ("Same time tomorrow? I’m kidding. Mostly.", "Let’s stop while we’re friends."),
            "brisk": ("I’m late. We’ll finish this.", "Got to run."),
            "strangers": (
                "Good to finally talk to you, {first}.",
                "Now I know your name.",
                "See? That wasn’t so hard.",
                "We should do this again, {first}.",
            ),
            "morning": ("Have a good one, {first}.",),
            "evening": ("Goodnight, {first}.",),
            "rain": ("Stay dry.",),
            "fog": ("Drive slow.",),
            "snow": ("Watch your step.",),
        },
        moment="part",
    ),
}


def openers() -> re.Pattern[str]:
    """Matches the few words in front of a point, whatever fills their slots."""

    def pattern(lead: str) -> str:
        return "".join(
            (r"[^”]+" if part == "said" else r"[^.?!,“”]+") if n % 2 else re.escape(part)
            for n, part in enumerate(re.split(r"\{(\w+)\}", lead))
        )

    leads = {
        x for move in MOVES.values() if move.leads for x in set(move.every()) - set(move.lines)
    }
    longest_first = sorted(leads, key=lambda x: (-len(x), x))
    return re.compile(rf"(?:{'|'.join(map(pattern, longest_first))})\s+(?=\S)")
