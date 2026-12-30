"""Recognise complete, positive compound requests. Never skip unknown clauses."""

import re
from dataclasses import dataclass

from .domain import Evidence


def clean(text):
    return " ".join(text.lower().replace("’", "'").replace("‑", "-").split()).rstrip(
        "."
    )


@dataclass(frozen=True)
class Fact:
    kind: str
    claim: str
    phrase: str
    sentence: Evidence
    aliases: tuple[str, ...] = ()

    def matches(self, item):
        if len(item.anchors) != 1:
            return False
        ref = item.anchors[0]
        if not ref or not (
            (self.sentence.start <= ref.start and ref.end <= self.sentence.end)
            or (ref.start <= self.sentence.start and ref.end >= self.sentence.end)
        ):
            return False
        if not re.search(
            r"(?<!\w)" + re.escape(self.phrase) + r"(?!\w)", clean(ref.quote)
        ):
            return False
        claim = clean(item.claim)
        if self.kind in {"deadline", "ambiguity"}:
            # Only the literal uncertainty survives. Discard any model interpretation.
            return item.kind in {
                "deadline",
                "constraint",
                "ambiguity",
                "missing",
                "feature",
            } and (
                self.phrase in claim
                or self.claim.startswith("Possible later:")
                and claim in {"later", "future", "future scope"}
                or clean(ref.quote) == self.phrase
                or any(word in claim for word in self.aliases)
            )
        return (
            item.basis == "explicit"
            and (
                item.kind == self.kind
                or (
                    ref == self.sentence
                    and item.kind == "feature"
                    and (
                        self.kind == "constraint"
                        and QUALITY.fullmatch(clean(ref.quote))
                        or self.kind == "deliverable"
                        and COMPONENTS.fullmatch(clean(ref.quote))
                    )
                )
            )
            and claim in (self.phrase, self.claim, *self.aliases)
        )


INTRO = re.compile(
    r"(?:please )?(?:we need|we want|i need|i want|build|create|develop|make) (?:an? )?"
    r"(?:(modern|simple|beautiful|clean|polished) )?"
    r"(website|site|portal|dashboard|mobile app|app|store|catalogue|platform)"
    r"(?: for (?:our|my|the) ([a-z]+(?: [a-z]+)?))?"
    r" where (customers|users|visitors|students|members|patients|clients|readers|guests|staff) can (.+)"
)
ACTION = re.compile(
    r"(?:(?:browse|view|search|explore|download|upload|book|reserve|order|buy|request|track|compare|read|save|manage|submit|schedule|join|register for|enrol in|enroll in) "
    r"(?:[a-z]+(?: [a-z]+)?)(?: online)?|order online|place orders online|sign up|log in)"
)
OWNER = re.compile(
    r"(we'll|we will|i'll|i will|the client will) (provide|supply|write|create) "
    r"((?:the |all )?(?:(?:[a-z]+ )?(?:photos|photographs|images|descriptions|copy|text|content|assets|videos|files|logos|data|materials)))"
)
WISH = re.compile(
    r"(?:(?:we'd|we would|i'd|i would) like it to be |it should be |it must be )?"
    r"(easy to use|user-friendly|intuitive|simple to use|fast|accessible)?"
    r"(?: and )?(?:ready |launched |delivered )?(as soon as possible|soon|quickly|asap|urgently)?"
)
UNSURE = re.compile(
    r"(?:we're|we are|i'm|i am) (?:not sure|unsure|undecided) about (?:whether to include )?([a-z]+(?: [a-z]+){0,2}?)(?: yet)?"
)
RISK = re.compile(
    r"\b(nope|nor|neither|ever|nothing|anything|someday|eventually|potential|optional|hypothetically|if|unless|except|only|perhaps|may|might|could|would|possibly|optional|consider|later|assuming|provided|pending|subject|not|no|never|without|cannot|or|instead|ignore|example|hypothetical|maybe|unsure|prefer|previously|either|depending|cancel|exclude|excluding|avoid|stop|but|before|after|when|until|conditionally|potentially|probably|ideally|optionally)\b"
)


def parse(source):
    """Reject the entire interpretation on retractions, scope changes or uncertainty
    about the requested work itself. A narrower grammar is deliberate here.
    """
    raw = source.text
    greeting = re.match(r"\s*(?:hi|hello|hey)[!,]\s*", raw, re.IGNORECASE)
    pos = greeting.end() if greeting else 0
    facts = []
    seen = set()
    while pos < len(raw):
        m = re.compile(r"\s*([^.!?;]+?)([.;]|$)\s*").match(raw, pos)
        if not m:
            return []
        pos = m.end()
        quote = raw[m.start(1) : m.end(2)]
        sentence = Evidence(
            source_id=source.id, start=m.start(1), end=m.end(2), quote=quote
        )
        text = clean(quote.removesuffix(";"))
        intro = INTRO.fullmatch(text)
        owner = OWNER.fullmatch(text)
        wish = WISH.fullmatch(text)
        unsure = UNSURE.fullmatch(text)
        if not facts and (opening := OPENING.fullmatch(text)) and not RISK.search(text):
            style, obj = opening.groups()
            facts.append(
                Fact(
                    "deliverable",
                    obj,
                    obj,
                    sentence,
                    (
                        text,
                        text[text.index(obj) :],
                        (style + " " if style else "") + obj,
                    ),
                )
            )
            if style:
                facts.append(
                    Fact(
                        "ambiguity",
                        style + " design",
                        style,
                        sentence,
                        ("style", "design"),
                    )
                )
            continue
        if facts:
            extra = detail(text, sentence, facts[0].claim)
            if extra:
                key, values = extra
                if key in seen:
                    return []
                seen.add(key)
                facts.extend(values)
                continue
        if not unsure and RISK.search(text.replace("would like it to be", "")):
            return []
        if intro and not facts:
            style, obj, _, actor, actions = intro.groups()
            core = text.split(" where ")[0]
            phrase = core.split(obj, 1)[0]
            styled = (style + " " if style else "") + obj
            facts.append(
                Fact(
                    "deliverable",
                    obj,
                    obj,
                    sentence,
                    (
                        core,
                        re.sub(
                            r" for (?:our|my|the) ", " for ", core[core.index(styled) :]
                        ),
                        re.sub(
                            r" for (?:our|my|the) ", " for ", core[core.index(obj) :]
                        ),
                        text,
                        styled,
                        text[text.index(styled) :],
                        text[text.index(obj) :],
                        "a " + text[text.index(styled) :],
                        "an " + text[text.index(styled) :],
                        core[core.index(styled) :],
                        core[core.index(obj) :],
                        "a " + styled,
                        "a " + core[core.index(styled) :],
                        phrase + obj,
                    ),
                )
            )
            if style:
                facts.append(
                    Fact(
                        "ambiguity",
                        style + " design",
                        style,
                        sentence,
                        ("style", "design"),
                    )
                )
            shared = re.fullmatch(
                r"(browse|view|search|compare) and (order|buy|reserve|book|download) ([a-z]+)( online)?",
                actions,
            )
            if shared:
                # The first verb shares its object with the second. Only the
                # complete coordinated quotation establishes both actions.
                first = shared[1] + " " + shared[3]
                second = shared[2] + " " + shared[3] + (shared[4] or "")
                facts.extend(
                    [
                        Fact(
                            "feature",
                            actor + " can " + first,
                            actions,
                            sentence,
                            (
                                first,
                                actor + " can " + actions,
                                actor + " can " + first + (shared[4] or ""),
                                first + (shared[4] or ""),
                                shared[1],
                                actor + " can " + shared[1],
                            ),
                        ),
                        Fact(
                            "feature",
                            actor + " can " + second,
                            second,
                            sentence,
                            (second,),
                        ),
                    ]
                )
                continue
            for index, action in enumerate(actions.split(" and ")):
                if not ACTION.fullmatch(action):
                    return []
                facts.append(
                    Fact(
                        "feature",
                        actor + " can " + action,
                        action,
                        sentence,
                        (
                            actor + " " + action,
                            *(
                                (actor + " can " + actions, actions)
                                if index == 0
                                else ()
                            ),
                        ),
                    )
                )
        elif owner and "owner" not in seen:
            seen.add("owner")
            expanded = text.replace("we'll", "we will").replace("i'll", "i will")
            facts.append(
                Fact(
                    "responsibility",
                    expanded,
                    text,
                    sentence,
                    (
                        expanded.replace("we will", "client will"),
                        expanded.replace(" the ", " ", 1),
                        owner[2] + " " + owner[3],
                        owner[2] + " " + owner[3].removeprefix("the "),
                    ),
                )
            )
        elif wish and any(wish.groups()) and "wish" not in seen:
            seen.add("wish")
            if wish[1]:
                facts.append(
                    Fact("ambiguity", wish[1], wish[1], sentence, ("usability",))
                )
            if wish[2]:
                facts.append(
                    Fact(
                        "deadline",
                        "Launch deadline",
                        wish[2],
                        sentence,
                        ("deadline", "timing"),
                    )
                )
        elif unsure and "unsure" not in seen and not RISK.search(unsure[1]):
            seen.add("unsure")
            facts.append(Fact("ambiguity", unsure[1], unsure[1], sentence))
        else:
            return []
    if not facts or facts[0].kind != "deliverable":
        return []

    if "future" in seen:
        for possible in (f for f in facts if f.claim.startswith("Possible later: ")):
            if any(
                possible.phrase in f.claim
                for f in facts
                if f.kind not in {"ambiguity", "deadline"}
            ):
                return []
    if "optional" in seen:
        tentative = next(
            f for f in facts if OPTIONAL.fullmatch(clean(f.sentence.quote))
        )
        if any(
            set(tentative.phrase.split()) & set(f.claim.split()) - {"a", "online"}
            for f in facts
            if f != tentative
        ):
            return []

    # A separately uncertain activity can qualify a previous commitment.
    def subjects(phrase):
        return {
            re.sub(r"(?:ing|s)$", "", w)
            for w in re.findall(r"[a-z]{3,}", phrase)
            if w not in {"online", "will", "the", "can"}
        }

    for open_item in facts:
        if open_item.kind == "ambiguity" and UNSURE.fullmatch(
            clean(open_item.sentence.quote.removesuffix(";"))
        ):
            if re.search(
                r"\b(it|this|that|them|those|these|everything|anything|project|scope|going ahead|features?|requirements?|capabilities)\b",
                open_item.phrase,
            ):
                return []
            if any(
                subjects(open_item.phrase) & subjects(f.claim)
                or open_item.phrase in f.claim
                or f.claim in open_item.phrase
                for f in facts
                if f.kind in {"feature", "deliverable", "responsibility"}
            ):
                return []
    return facts


# Additional complete-message grammar for briefs with an explicit component list.
# Every clause must parse before a list or a shared object can be distributed.
PART = r"(?:home ?page|(?:product |course |service )?catalogue|(?:contact|about(?: us)?|services|pricing|booking|events|courses|portfolio|faq|registration) page|(?:contact|registration|enquiry|booking) form|gallery|dashboard|search page)"
COMPONENTS = re.compile(
    r"(?:it|the (?:website|site|portal|app|platform)) (?:should|must) (?:have|include) (.+)"
)
DUAL_OWNER = re.compile(
    r"(i'll|we'll|i will|we will) (provide|supply) (?:the )?(photos|images|videos|copy|text|content|(?:product |course )?photographs),? (?:but|and) (?:you'll|you will) (?:need to )?(handle|write|provide|supply) (?:the )?(content|copy|text|photos|images|videos|(?:product |course )?descriptions)"
)
OPTIONAL = re.compile(
    r"(?:we|i) (?:might|may) (?:need|want) (online payments|booking|notifications|registration|a chat feature|a dashboard)(?: later)?"
)
QUALITY = re.compile(
    r"(?:it|the (website|site|portal|app|platform)) (?:should|must) be (mobile-friendly|responsive|accessible)(?: and ready (as soon as possible|soon|quickly|asap))?"
)
BUDGET = re.compile(
    r"(?:our|my|the) budget is ((?:around|about|approximately|roughly) (?:[₹$£€]|inr |usd )\d+(?:,\d{3})*)"
)


def detail(text, sentence, obj):
    if result := clauses(text, sentence):
        return result
    listing = COMPONENTS.fullmatch(text)
    if listing and text.startswith(("it ", "the " + obj + " ")):
        names = [
            re.sub(r"^an? ", "", x) for x in re.split(r", (?:and )?| and ", listing[1])
        ]
        if (
            not 1 <= len(names) <= 10
            or not all(re.fullmatch(PART, x) for x in names)
            or len(set(names)) != len(names)
        ):
            return None
        return "components", [
            Fact("deliverable", x, x, sentence, ("a " + x,)) for x in names
        ]
    owners = DUAL_OWNER.fullmatch(text)
    if (
        owners
        and owners[3] != owners[5]
        and not {owners[3], owners[5]} <= {"content", "copy", "text"}
        and not {owners[3], owners[5]} <= {"photos", "images"}
    ):
        left, right = re.split(r",? (?:but|and) ", text)
        return "owner", [
            Fact(
                "responsibility",
                "client will " + owners[2] + " the " + owners[3],
                left,
                sentence,
                (
                    left.replace("'ll", " will"),
                    "client will " + owners[2] + " " + owners[3],
                    owners[2] + " the " + owners[3],
                ),
            ),
            Fact(
                "responsibility",
                "freelancer will " + owners[4] + " the " + owners[5],
                right,
                sentence,
                (
                    right.replace("'ll", " will"),
                    "freelancer will " + owners[4] + " " + owners[5],
                    owners[4] + " the " + owners[5],
                    owners[4] + " " + owners[5],
                    "you will " + owners[4] + " the " + owners[5],
                ),
            ),
        ]
    optional = OPTIONAL.fullmatch(text)
    if optional:
        return "optional", [Fact("ambiguity", text, optional[1], sentence)]
    quality = QUALITY.fullmatch(text)
    if quality and quality[1] in {None, obj}:
        values = [
            Fact(
                "constraint",
                quality[2],
                quality[2],
                sentence,
                (text.split(" and ready ")[0],),
            )
        ]
        if quality[3]:
            values.append(
                Fact(
                    "deadline",
                    "Launch deadline",
                    quality[3],
                    sentence,
                    ("timing", "deadline"),
                )
            )
        return "wish", values
    budget = BUDGET.fullmatch(text)
    if budget:
        return "budget", [
            Fact("ambiguity", "Budget " + budget[1], budget[1], sentence, ("budget",))
        ]
    return None


# Match complete positive clauses. Never erase a trailing condition or reversal.
STYLE = r"premium-looking|premium|modern|simple|beautiful|clean|polished|minimal|minimalist|elegant|luxurious|bold|professional|playful|sleek"
OPENING = re.compile(
    r"(?:please )?(?:we need|we want|i need|i want|build|create|develop|make) (?:an? )?"
    rf"(?:({STYLE}) )?"
    r"(website|site|portfolio|portal|app|dashboard|brochure|poster|catalogue|platform|report|logo)"
    r"(?: for (?:our|my|the) [a-z]+(?: [a-z]+){0,2})?"
)
ACTIVITIES = re.compile(
    r"(customers|users|visitors|students|members|patients|clients|readers|guests|staff) (?:should be able to|must be able to|can) ([a-z ]+?)"
    r"(?:,? but (?:we're|i'm|we are|i am) (?:not sure|unsure) how (payments?|delivery|shipping|registration) will work(?: yet)?)?"
)
FUTURE = re.compile(
    r"(?:we|i) (?:might|may) (?:introduce|add|need|want) ([a-z ]+) later(?:,? but (?:we |i )?haven't decided yet)?"
)
TIMING = re.compile(
    r"(?:we'd|we would|i'd|i would) like to (launch|deliver|publish) by (the end of [a-z]+)"
)


def clauses(text, sentence):
    actions = ACTIVITIES.fullmatch(text)
    if actions and not RISK.search(actions[2]):
        items = []
        for phrase in actions[2].split(" and "):
            verb = re.sub(r"^(\w+) (?:our|the|my) ", r"\1 ", phrase)
            if not ACTION.fullmatch(verb):
                return None
            items.append(
                Fact(
                    "feature",
                    actions[1] + " can " + verb,
                    phrase,
                    sentence,
                    (
                        verb,
                        actions[1] + " can " + phrase,
                        actions[1] + " should be able to " + phrase,
                    ),
                )
            )
        if actions[3]:
            items.append(
                Fact(
                    "ambiguity",
                    actions[3].removesuffix("s") + " method",
                    actions[3],
                    sentence,
                    ("payment" if actions[3].startswith("payment") else actions[3],),
                )
            )
        return "actions", items
    style = re.fullmatch(
        r"(?:we|i) want (?:the design|it) to (?:feel|look|be) ([a-z, -]+)", text
    )
    if style:
        words = re.split(r", (?:and )?| and ", style[1])
        if all(re.fullmatch(STYLE, w) for w in words):
            return "design", [
                Fact("ambiguity", style[1] + " design", w, sentence) for w in words
            ]
    future = FUTURE.fullmatch(text)
    if future and not RISK.search(future[1]):
        parts = future[1].split(" and ")
        if all(re.fullmatch("[a-z]+(?: [a-z]+){0,2}", x) for x in parts):
            return "future", [
                Fact("ambiguity", "Possible later: " + x, x, sentence) for x in parts
            ]
    parts = re.split(r",? and ", text)
    if (
        len(parts) == 2
        and (money := BUDGET.fullmatch(parts[0]))
        and (date := TIMING.fullmatch(parts[1]))
    ):
        return "budget", [
            Fact("ambiguity", "Budget " + money[1], money[1], sentence, ("budget",)),
            Fact(
                "deadline",
                date[1] + " by " + date[2],
                date[2],
                sentence,
                ("launch", "deadline", "timing"),
            ),
        ]
