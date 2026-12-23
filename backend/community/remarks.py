"""
What neighbors say outside an argument: small talk and what comes back, a note
to self after a talk, why they stand where they stand, a word about a headline,
the morning after. The moves of a conversation are in ``grammar.py``; the same
rules hold here. Nothing names an option, a town or an issue, and written
voices never use any of it.

What people say about their work, and how they get away to it, is next to the
work itself in ``defaults.json``.
"""

from __future__ import annotations

from functools import lru_cache

from .neighbors import defaults

#: Something to say, and what comes back.
Chat = tuple[str, tuple[str, ...]]

#: What passes between people when nothing is at stake. ``any`` goes anywhere;
#: ``gentle`` is for after something hard; the rest wait for the weather or the
#: hour. A scenario adds its own per town (``small_talk`` in community.json).
SMALL_TALK: dict[str, tuple[Chat, ...]] = {
    "any": (
        ("You still have my ladder.", ("I know. I’ve been taking the long way home.",)),
        (
            "Your dog got out again. He’s fine. He’s on my porch.",
            ("He likes your porch better than mine.", "Did you feed him? Don’t feed him."),
        ),
        (
            "I found a glove. Is it yours?",
            ("That’s mine. Where’s the other one?", "No, but I’m missing one just like it."),
        ),
        ("We should have you over.", ("Name the day. I’ll bring dessert.",)),
        (
            "I finally cleaned out the garage. I found your book.",
            ("I’d given up on it. Was it any good?",),
        ),
        (
            "Did you ever get that window to close?",
            ("It closes. Now it won’t open.", "I put a chair in front of it."),
        ),
        ("I’ve been meaning to call you.", ("I’ve been meaning to pick up.",)),
        (
            "Somebody keeps leaving a newspaper on my steps. I never ordered one.",
            ("Is the crossword done? Then it’s not mine.",),
        ),
        ("My sister says hello.", ("Tell her hi. Is she talking to you again?",)),
        ("I went in for milk and came out with a plant.", ("Did you get the milk?",)),
        ("My neighbor waved at me. Turned out it was a bee.", ("Did you wave back?",)),
        (
            "The kid next door is learning the trumpet.",
            ("I know. I live on the other side.",),
        ),
        ("I fixed the gate, and now I miss the squeak.", ("I’ll come by and squeak for you.",)),
        (
            "There was a cat asleep on my car, so I walked.",
            ("That’s everybody’s cat.", "You did the right thing."),
        ),
        ("I’ve had soup four days in a row.", ("What kind?",)),
        ("I can’t find my good scissors.", ("They’re in the car. They’re always in the car.",)),
        (
            "I put my keys in the refrigerator. That’s the kind of week it is.",
            ("Check the freezer for your glasses.",),
        ),
        (
            "I tried that bread recipe. The birds won’t touch it.",
            ("I use mine for a doorstop.",),
        ),
        ("I’ve started doing the crossword in pen.", ("How’s that going?", "Who are you?")),
        ("I went out in two different shoes today. Nobody said a word.", ("I was about to.",)),
        (
            "Something in my house is beeping. I can’t find it.",
            ("It’s the one over the stairs. It’s always the one over the stairs.",),
        ),
        (
            "I got to the front of the line and forgot what I wanted.",
            ("I’d have panicked and bought gum.", "What’d you get?"),
        ),
        ("The doctor says I should walk more. So here I am.", ("I changed doctors.",)),
        (
            "The squirrels got the bird feeder. Not the seed. The feeder.",
            ("I saw it go by.", "They’ve got plans for it."),
        ),
        ("I’ve been humming the same commercial since breakfast.", ("Thanks. Now it’s mine.",)),
        (
            "I’m on chapter three. I’ve been on chapter three all year.",
            ("Don’t tell me how it ends.",),
        ),
        (
            "I bought the big pack of batteries. Now nothing needs batteries.",
            ("Something will, as soon as you lose them.",),
        ),
        (
            "Somebody parked so close I had to climb in the other side.",
            ("I’d have paid to see that.",),
        ),
    ),
    "gentle": (
        ("How are you holding up?", ("I’m all right. Thanks for asking.", "Some days.")),
        ("Come eat with us Sunday.", ("I’d like that.", "What can I bring?")),
        ("You need anything from the store?", ("I’m fine. But thank you.", "Milk. Thank you.")),
        ("I made too much soup. I’ll bring you some.", ("You don’t have to do that. Thank you.",)),
        ("How’s everybody at home?", ("Hanging in. Thank you.", "Tired. Good, but tired.")),
    ),
    "clear": (
        ("Would you look at that sky.", ("I’m looking. I almost called in sick.",)),
        (
            "I can’t complain about the weather. I’ll find something else.",
            ("I have faith in you.",),
        ),
        ("It’s nice enough to eat outside, if you bring a coat.", ("I’ll bring two.",)),
    ),
    "cloudy": (
        ("The sky can’t make up its mind, either.", ("At least nobody’s sending it flyers.",)),
        ("My knee says rain.", ("Mine says stairs.",)),
    ),
    "rain": (
        (
            "I own four umbrellas. They’re all somewhere else.",
            ("One of them’s at my house.",),
        ),
        ("It’s coming down sideways.", ("Get under here.",)),
        ("I stepped in the puddle. You know the one.", ("Everybody knows the one.",)),
        ("It’s good for the garden, they tell me.", ("I don’t have a garden. I have a gutter.",)),
    ),
    "fog": (
        ("I couldn’t find my own mailbox this morning.", ("Did you try the street?",)),
        ("I said good morning to a hydrant.", ("Did it say how it’s voting?",)),
    ),
    "snow": (
        ("I had just put the shovel away.", ("That’s what did it.",)),
        ("Well, there goes the parking.", ("What parking?",)),
    ),
    "morning": (
        ("I haven’t had my coffee. Be kind.", ("I haven’t either. Good luck to us.",)),
        ("You’re out early.", ("So are you.", "I couldn’t sleep. You?")),
        ("I’ve been up since four. Don’t ask.", ("I wasn’t going to.",)),
    ),
    "evening": (
        ("Long day.", ("Go home, {first}.", "They’re all long this week.")),
        ("You heading home?", ("As soon as I remember where I parked.",)),
        ("What are you having for dinner?", ("Cereal, if nobody stops me.",)),
    ),
}

#: What comes back when nobody has written the answer: to a thing somebody
#: says, and to a thing somebody asks.
COMING_BACK: dict[str, tuple[str, ...]] = {
    "said": (
        "That sounds about right.",
        "There’s always something.",
        "You don’t say.",
        "I believe it.",
        "I heard about that.",
        "Is that right?",
        "Well, now I’ve heard everything.",
        "Of course.",
        "That figures.",
        "Get out of here.",
        "Now that I can picture.",
        "I’m not even surprised.",
        "I’m telling them that one at home.",
        "You should write these down.",
        "Ha. Sure.",
    ),
    "asked": (
        "Beats me.",
        "Don’t look at me.",
        "I’ll ask around.",
        "I’ve wondered that myself.",
        "Nobody tells me anything.",
    ),
}


@lru_cache(maxsize=1)
def _trades() -> dict[str, tuple[Chat, ...]]:
    return {
        job["title"]: tuple((say, tuple(back)) for say, back in job.get("small_talk", []))
        for job in defaults()["occupations"]
    }


def about_work(occupation: str) -> tuple[Chat, ...]:
    """Something that happened at work, for someone who does this for a living."""
    return _trades().get(occupation, ())


@lru_cache(maxsize=1)
def _getaways() -> dict[str, tuple[str, ...]]:
    return {what: tuple(lines) for what, lines in defaults()["partings"].items()}


def off_to(activity: str) -> tuple[str, ...]:
    """How someone gets away who has this to go back to."""
    return _getaways().get(activity, ())


def coming_back(said: str) -> tuple[str, ...]:
    """What can be said to a piece of small talk from the book, if it is one."""
    pools = (*SMALL_TALK.values(), *_trades().values())
    return next((back for pool in pools for line, back in pool if line == said), ())


#: What a talk left someone with, when it left them with anything. {said} is
#: what the other one actually said, whatever it was; {point} the same when
#: anybody could repeat it, {story} when it was about their own life.
TAKEAWAYS: dict[str, tuple[str, ...]] = {
    "moved": (
        "I think {who} changed my mind.",
        "I went in one way and came out another. {who}, of all people.",
        "I think {who}’s right about that.",
        "“{said}” I think that did it.",
        "“{point}” I tried to argue with that all the way home.",
        "“{story}” I didn’t have anything to put up against that.",
        "I’m going to have to tell people I’ve changed my mind.",
    ),
    "firmed": (
        "{who} and I see it the same way.",
        "Good to know I’m not the only one.",
        "{who} has it right.",
        "“{point}” I’ll be repeating that.",
        "“{point}” I wish I’d said it first.",
        "“{point}” That’s it. That’s all I’ve been trying to say.",
        "“{point}” Somebody put that on a sign.",
        "“{story}” That’s why. Right there.",
        "“{story}” I’ll remember that when I vote.",
        "“{story}” {who} isn’t making that up.",
        "So it’s not just me.",
        "I feel better about it than I did yesterday.",
        "It helps to hear {who} say it.",
        "I stood up a little straighter after that.",
        "I knew there was a reason I liked {who}.",
        "I’ll sleep better. I didn’t expect that from a talk with {who}.",
        "That’s two of us, then. That’s practically a club.",
        "I’d started to wonder. I’ve stopped wondering.",
    ),
    "softened": (
        "{who} got under my skin a little.",
        "I’m less sure than I was.",
        "I was fine until {who} said that.",
        "“{said}” I can’t shake it.",
        "“{said}” That one followed me home.",
        "“{point}” I don’t like how much sense that makes.",
        "“{story}” What do you say to that?",
        "I don’t have a good answer for {who}.",
        "I told {who} I hadn’t moved. I moved a little.",
        "I’d have rather not heard that from {who}.",
        "I keep starting to answer {who} and stopping.",
    ),
    "held": (
        "Heard {who} out. Still where I was.",
        "I like {who}. I don’t like the argument.",
        "“{point}” Maybe. I’m not moving.",
        "“{point}” I’ve heard it. I’ll hear it again.",
        "“{point}” Fine. That isn’t what I’m voting on.",
        "“{story}” I believe it. I’m still where I was.",
        "“{story}” I felt that one. I didn’t move.",
        "{who} and I could do this all week.",
        "I thought of a better answer for {who} ten minutes later.",
        "Nobody budged. We’re still friends.",
        "{who} means it. So do I.",
        "{who} has a point. It isn’t mine.",
        "We don’t agree, and we were nice about it.",
        "I still think {who}’s wrong. I’d still lend {who} my car.",
    ),
    "question": (
        "I owe {who} an answer. “{said}”",
        "“{said}” I had nothing to say to that.",
        "“{point}” Somebody must have an answer.",
        "I should have had something for {who}.",
        "“{said}” I’ve been answering that in my head ever since.",
        "I went quiet on {who}. I don’t like going quiet.",
        "“{point}” I’m going to ask somebody about that.",
    ),
    "chewing": (
        "“{said}” I’ll be chewing on that.",
        "{who} gave me something to think about.",
        "I’m going to ask around. “{point}”",
        "“{point}” One more for the list.",
        "“{story}” I didn’t say much. I listened.",
        "Not decided. Closer, maybe.",
        "I still don’t know. I know a little more.",
        "I nodded at {who} a lot. I’m not sure what I was nodding at.",
        "Everybody sounds right while they’re talking.",
    ),
    "quarrel": (
        "I shouldn’t have let {who} get to me.",
        "That got away from us.",
        "I was right, and I still feel bad.",
        "I’ll give it a day.",
        "I thought of six more things to say, all of them on the way home.",
        "{who} and I don’t need to talk about this again.",
        "I said it louder than I meant to.",
    ),
    "repair": (
        "Good to be right with {who} again.",
        "I should have done that days ago.",
        "That was easier than I thought.",
        "I’d missed {who}.",
        "Neither of us said what it was about. Fine by me.",
    ),
}

#: Why someone stands where they stand now, in a sentence a neighbor could
#: repeat. First by what happened to them, then by what did it. {said} is what
#: the other person actually said.
REASONS: dict[str, dict[str, tuple[str, ...]]] = {
    "settled": {
        "person": (
            "It was {who}. “{said}”",
            "{who} settled it for me. “{said}”",
            "I kept coming back to something {who} said. “{said}”",
            "I’d been waiting for somebody to put it like {who} did. “{said}”",
            "“{said}” That was {who}. I stopped looking after that.",
            "{who} said it and I had no more questions. “{said}”",
            "I got talking with {who}, and that settled it.",
        ),
        "news": (
            "It was in the paper. “{headline}.” After that I stopped going back and forth.",
            "I saw the headline and I knew. “{headline}.”",
            "I read it at the counter and folded the paper. “{headline}.” That was that.",
            "“{headline}.” I’d been waiting for something to push me. That did.",
            "I’d run out of excuses by the second paragraph. “{headline}.”",
        ),
        "event": ("{event}. I came home knowing.",),
        "deadline": (
            "The vote is days away. I’m going with the lean I already had.",
            "I’ve put it off long enough. I know which way I was leaning.",
            "I ran out of days to think. I think I’d thought enough.",
        ),
        "self": (
            "It got quiet, and I was where I’d been all along.",
            "Nobody talked me into it. I just stopped arguing with myself.",
            "I woke up and it was decided.",
        ),
    },
    "wavering": {
        "person": (
            "I was sure until {who}. “{said}”",
            "I haven’t been sure since {who} said it. “{said}”",
            "I can’t get around {who}. “{said}”",
            "“{said}” That was {who}. I had it all worked out before that.",
            "I got talking with {who}, and now I don’t know.",
        ),
        "news": (
            "The headline took the wind out of me. “{headline}.”",
            "I had it settled, and then I saw the paper. “{headline}.”",
            "I read it twice, and now I’m not sure of anything. “{headline}.”",
            "“{headline}.” I’d been so sure at breakfast.",
        ),
        "event": ("{event}. I came home less sure.",),
        "self": (
            "It wore off. I’m back to not knowing.",
            "The more I hear, the less I’d swear to.",
            "I thought I knew. I thought so last week, too.",
            "Everybody sounds right while they’re talking.",
            "I go to bed one way and wake up the other.",
            "I’m not ready. I’d rather say so than guess.",
            "I had it yesterday.",
            "Ask me in an hour.",
        ),
    },
    # Not decided, and not last time either: nearer to it now, or no nearer.
    "closer": {
        "self": (
            "Not yet. I’m closer than I was.",
            "I’m leaning. I’m not ready to say it out loud.",
            "I’m getting there. Don’t rush me.",
            "I could tell you which way I lean. I couldn’t swear to it.",
            "There’s one thing I’d still like to hear.",
            "I’ve quit going around in circles. That’s a start.",
        ),
    },
    "unsure": {
        "self": (
            "The more I hear, the less I’d swear to.",
            "Everybody sounds right while they’re talking.",
            "I go to bed one way and wake up the other.",
            "I was leaning. I’ve stopped.",
            "I’m not ready. I’d rather say so than guess.",
            "I was closer before. Don’t ask me what happened.",
        ),
    },
    "switched": {
        "person": (
            "I had it wrong. {who} got there first. “{said}”",
            "{who} turned me. “{said}”",
            "I didn’t expect to end up here. Ask {who}. “{said}”",
            "“{said}” I couldn’t argue with {who}, so I stopped.",
            "I got talking with {who}, and I came home on the other side.",
        ),
        "news": (
            "I can’t stay where I was after that headline. “{headline}.”",
            "“{headline}.” I’d been looking for a way out, and there it was.",
        ),
        "event": ("{event}. I went in one way and came out the other.",),
        "self": ("I stopped defending it, and that told me something.",),
    },
    "firmer": {
        "person": (
            "Surer than I was. {who} has it right. “{said}”",
            "{who} said it better than I could. “{said}”",
            "“{said}” That was {who}, and I’ve been surer since.",
            "{who} and I see it the same way. It helps.",
        ),
        "news": (
            "It was in the paper, plain as day. “{headline}.”",
            "I didn’t need another reason, and then I got one. “{headline}.”",
            "“{headline}.” That’s what I’ve been saying.",
            "I cut it out. “{headline}.” It’s on the refrigerator.",
            "I knew it before the paper did. “{headline}.”",
        ),
        "event": ("{event}. It only made me surer.",),
        "self": (
            "The longer I sit with it, the surer I am.",
            "I keep trying the other side on. It doesn’t fit.",
            "Nothing I heard today changed it.",
            "It’s the same answer every night. I’ve stopped checking.",
            "I know what I think. It’s a relief, to be honest.",
            "I listened to everybody. I’m still here.",
        ),
    },
    "shaken": {
        "person": (
            "Still where I was, but {who} landed one. “{said}”",
            "I haven’t moved. I’m sleeping worse, though. {who} said, “{said}”",
            "“{said}” That was {who}. I don’t have an answer, and I haven’t moved.",
            "Still where I was. {who} made it harder, though.",
        ),
        "news": (
            "I’m staying, but I didn’t enjoy the paper. “{headline}.”",
            "“{headline}.” That one’s hard to explain at dinner. I’m staying.",
            "I’m still here. I wish I’d skipped to the weather. “{headline}.”",
        ),
        "event": ("{event}. I’m still here, with less in the tank.",),
        "self": ("I’m still here. I’d just say it quieter.", "Still here. Don’t push."),
    },
}

#: Somebody who has not decided, on the first day.
NOT_YET = (
    "I haven’t made up my mind.",
    "I’m still listening.",
    "I could go either way.",
    "Ask me in a week.",
    "I don’t know yet, and I don’t mind saying so.",
    "I’ve heard a lot. I haven’t heard the thing.",
)

#: The first words anyone says about a headline, by what it did to them.
GOOD_NEWS: dict[str, tuple[str, ...]] = {
    "changes_mind": (
        "Well. That changes it for me.",
        "I had it all worked out until I read that.",
        "I read it standing up. Then I sat down.",
    ),
    "strengthens_current": (
        "There it is, in print.",
        "I’ve been telling people.",
        "Cut that out and put it on the fridge.",
        "Good. Finally.",
        "I read that one out loud at home.",
    ),
    "weakens_current": (
        "I didn’t want to read that today.",
        "That doesn’t help my side any.",
        "Somebody’s going to bring that up at dinner.",
        "Fine. Good for them.",
    ),
    "no_effect": (
        "Same paper, different day.",
        "I read it twice, and I’m still me.",
        "I skipped to the weather.",
        "Good. I still have to do the laundry.",
    ),
}

#: The same, when the headline counts against somebody. Nobody is pleased by
#: it, whoever it helps.
BAD_NEWS: dict[str, tuple[str, ...]] = {
    "changes_mind": (
        "Well. I can’t not have read that.",
        "I had it all worked out until I read that.",
        "No. I can’t stay where I was after that.",
        "I read it standing up. Then I sat down.",
        "That’s it for me. I’m sorry, but that’s it.",
        "I’m going to have to think again.",
    ),
    "strengthens_current": (
        "There it is, in print.",
        "I’d have liked to be wrong about that.",
        "And people ask me why I vote the way I do.",
        "I’ve been telling people. I didn’t enjoy it.",
        "That’s what I was afraid of.",
        "I knew it. I didn’t want to know it.",
        "Well, now it isn’t only me saying so.",
    ),
    "weakens_current": (
        "I didn’t want to read that today.",
        "That doesn’t help my side any.",
        "I can’t defend that. I’m not going to try.",
        "Ouch.",
        "I’m still where I was. I just feel worse about it.",
        "Somebody’s going to bring that up at dinner, and I won’t have an answer.",
    ),
    "no_effect": (
        "That’s somebody’s whole week, right there.",
        "I don’t like it. It doesn’t change my vote.",
        "I read it twice. Then I put it down.",
        "I’m sorry for whoever that lands on.",
        "Huh. I don’t know what to do with that.",
        "It’s bad. I’m still where I was.",
        "I’ll wait and see what it turns out to be.",
        "I heard. I’ve got no opinion worth having yet.",
    ),
}

#: The same, when somebody stops them and asks. Nobody knows yet whether it is
#: good news or bad, so none of these says, and none is a joke.
ASKED_ABOUT_NEWS: dict[str, tuple[str, ...]] = {
    "changes_mind": (
        "Well. That changes it for me.",
        "I had it all worked out until I heard that.",
        "I’m going to have to think again.",
        "That’s the one that did it.",
        "I can’t stay where I was after that.",
    ),
    "strengthens_current": (
        "Well, there it is.",
        "That only makes me surer.",
        "And people ask me why I vote the way I do.",
        "Now it isn’t only me saying so.",
        "I’d already made up my mind. That didn’t hurt.",
        "Put that with my other reasons.",
        "See, that’s the sort of thing I mean.",
        "If I was leaning before, I’m standing there now.",
        "My sister called me about it before you did.",
        "I read it out loud at the table.",
        "That goes right on top of everything else.",
        "I’ve been telling people.",
    ),
    "weakens_current": (
        "That doesn’t help my side any.",
        "I’m going to hear about that at work.",
        "I’m still where I was. I’d just say it quieter.",
        "That one’s going to take some explaining.",
        "I’ll wait for the second story. There’s always a second story.",
        "Somebody’s going to bring that up at dinner, and I won’t have an answer.",
        "I put the paper down and did the dishes.",
        "I’m not switching over it. I did think about it.",
        "I’d have skipped that one if I could.",
        "I don’t have a good way to explain that.",
    ),
    "no_effect": (
        "I heard. I’ve got no opinion worth having yet.",
        "I’ll wait and see what it turns out to be.",
        "Huh. I don’t know what to do with that.",
        "That isn’t what I’m voting on.",
        "I read it twice, and I’m still where I was.",
        "I don’t know enough about it to be loud.",
        "I’d want to hear it from somebody who was there.",
        "Ask me again in a day or two.",
        "I saw it. I’ve got a lot going on.",
        "There’ll be something else tomorrow.",
    ),
}

#: Any of these three from somebody who has not decided, and so has no side to
#: be surer of and no choice to defend.
WHEN_TORN: dict[str, tuple[str, ...]] = {
    "changes_mind": (
        "That’s the one that did it.",
        "Well. That settles it for me.",
        "I’ve been on the fence for weeks. I’m off it.",
        "I couldn’t pick. I can now.",
    ),
    "strengthens_current": (
        "That doesn’t settle it. It does count.",
        "I haven’t decided, and I’ll be thinking about that one.",
        "I keep a list in my head. That’s on it now.",
        "I’m leaning a little more than I was this morning. Only a little.",
        "I’m closer than I was. I’m not there.",
        "I don’t have a side yet. That one pulls at me.",
        "I still don’t know how I’m voting. I know I’ll be thinking about that.",
        "That’s the sort of thing that’s going to decide it for me.",
        "I’ll remember that on the day.",
    ),
    "weakens_current": (
        "I’d started to lean. Now I want to think again.",
        "Every time I think I’m close, something like that comes along.",
        "I was going back and forth before that. I still am.",
        "I haven’t decided, and that doesn’t make it easier.",
        "I keep a list in my head. That’s on it now.",
        "I thought I’d know by now. I don’t.",
        "I’m glad I hadn’t promised anybody anything.",
        "That’s one more thing on the other side of the page.",
        "I still don’t know how I’m voting. I know I’ll be thinking about that.",
    ),
}

#: The morning after, for people who voted for the winner, for somebody else,
#: or for nobody.
AFTER: dict[str, tuple[str, ...]] = {
    "won": (
        "Well, we did it. Now they have to do it.",
        "I slept fine.",
        "I’m going to be insufferable until about noon.",
        "I keep checking that it’s still true.",
        "I called my sister before the coffee was done.",
        "I didn’t say a word at the counter. I just tipped better.",
        "My side won. My recycling’s still out there.",
        "I’d have been all right either way. That’s a lie.",
    ),
    "lost": (
        "I’ll live. I’ll complain, but I’ll live.",
        "That’s that, then. The trash still goes out tonight.",
        "We’ll see. I hope I was wrong.",
        "I’ve got to be nice about it. Give me till lunch.",
        "I turned it off at ten and went to bed.",
        "I’ve lost before. The coffee tastes the same.",
        "My neighbor waved at me. I waved back. It took something.",
        "I’m not talking about it. What did you hear?",
    ),
    "neither": (
        "I missed it. I’ll hear about that.",
        "Same town this morning, as far as I can tell.",
        "I should have gone. I know. I know.",
        "Everybody’s got a face on today. I just came for coffee.",
    ),
}

#: What went into the box and why, by what the choice rested on. {why} is the
#: reason they would give, in the scenario's words for it.
BALLOTS: dict[str, tuple[str, ...]] = {
    "held": (
        "{label}. {why}",
        "I voted {label}. {why}",
        "{label}, same as I’ve been saying. {why}",
        "{label}. I didn’t need long in there. {why}",
    ),
    "stuck": ("{label}. I said I would.", "{label}. I’d made up my mind a while back."),
    "leaning": (
        "{label}. It was close, right up to the last minute.",
        "{label}, by a hair.",
        "{label}. I was still going back and forth in the line.",
    ),
    "party": (
        "I never did decide, so I went with my side. {label}.",
        "{label}. Nobody had talked me out of it.",
    ),
    "first_instinct": (
        "I went back to my first instinct. {label}.",
        "{label}. I ended up where I started.",
    ),
    "blank": (
        "I couldn’t choose, so I left it blank.",
        "I stood there a while. Then I turned it in empty.",
        "Nobody got me all the way there. I left it blank.",
    ),
    "stayed_home": (
        "I didn’t make it to the polls.",
        "I meant to go. The day got away from me.",
        "It was one thing and then another, and then it was over.",
        "I drove past twice. I didn’t stop.",
        "By the time I looked up, they’d closed.",
        "I had it on the list. It’s still on the list.",
        "I never got out of the house. I’m not proud of it.",
        "I thought I had another hour.",
    ),
}
