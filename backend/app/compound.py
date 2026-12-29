"""Recognise complete, positive compound requests. Never skip unknown clauses."""

import re
from dataclasses import dataclass

from .domain import Evidence


def clean(text):
    return " ".join(text.lower().replace("’", "'").split()).rstrip(".")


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
        if not re.search(r"\b" + re.escape(self.phrase) + r"\b", clean(ref.quote)):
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
                or clean(ref.quote) == self.phrase
                or any(word in claim for word in self.aliases)
            )
        return (
            item.basis == "explicit"
            and item.kind == self.kind
            and claim in (self.phrase, self.claim, *self.aliases)
        )


INTRO = re.compile(
    r"(?:please )?(?:we need|we want|build|create|develop|make) (?:an? )?"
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
