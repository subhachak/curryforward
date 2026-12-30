"""Auto-research for imported recipes: fill the gaps, keep what the cook wrote.

An imported recipe already has its ingredients, quantities and steps. It goes
through the same research crew as a new recipe, but only the fields a
spreadsheet doesn't carry are taken from the result. Steps are reworded by a
separate pass that cannot change how many there are.
"""
from __future__ import annotations

import json
import re
from copy import deepcopy

from .llm_client import litellm_completion

# Everything the crew may add. Its name, category, ingredients and steps are never taken.
FILL_FIELDS = ("intro", "history", "cuisine_tags", "prep_time_minutes", "cook_time_minutes", "tips", "watch_outs")


def recipe_as_prompt(document: dict) -> str:
    """The recipe written out, so the crew researches this version of the dish."""
    lines = [
        "This is the cook's own finished recipe. Describe and support THIS version. "
        "Do not change its ingredients, quantities or steps, and do not pull it towards a generic version.",
        "Everything you write is published for the person cooking it. Address that reader, never the "
        "recipe's author. Where the recipe is unclear or inconsistent, the tip or watch-out says what to do "
        "and does not ask anyone to confirm it.",
        "",
        f"Name: {document.get('name')}",
        "Ingredients:",
    ]
    for component in document.get("components") or []:
        lines.append(f"[{component.get('component_name')}]")
        for ingredient in component.get("ingredients", []):
            lines.append(f"- {_written_measure(ingredient)} {ingredient.get('name')}".replace("-  ", "- "))
    lines.append("Steps:")
    lines.extend(f"{i}. {step.get('instruction')}" for i, step in enumerate(document.get("steps") or [], 1))
    return "\n".join(lines)


def _written_measure(ingredient: dict) -> str:
    for option in ingredient.get("unit_options") or []:
        if option.get("amount") is not None:
            return f"{option['amount']:g} {option.get('unit') or ''}".strip()
    grams = ingredient.get("gram_amount")
    return f"{grams:g} g" if grams else ""


def _numbers(text: str) -> list[str]:
    """Temperatures, times and amounts, which a rewording must not touch."""
    return sorted(re.findall(r"\d+(?:\.\d+)?|[¼½¾⅓⅔⅛]", text))


def reword_steps(document: dict, model: str) -> tuple[list[dict], int, object]:
    """One call: the same steps in cleaner words. Returns (steps, kept_as_written, response).

    A step keeps its original wording if the reply drops or changes a number in
    it, and every step does if the reply doesn't have exactly the same count.
    """
    steps = deepcopy(document.get("steps") or [])
    originals = [str(step.get("instruction") or "") for step in steps]
    response = litellm_completion(
        model=model,
        messages=[
            {
                "role": "system",
                "content": (
                    "You copy-edit the steps of a cook's own recipe into clear, friendly, correct English. "
                    "Change the wording only. Keep every action, ingredient, quantity, temperature, time, "
                    "visual cue and warning, and the order. Keep digits as digits. Add no new advice or facts. "
                    "Do not merge, split, add or remove steps, even a very short one or a heading. "
                    f'Reply with JSON only: {{"steps": [...]}} holding exactly {len(originals)} strings, '
                    "without numbering."
                ),
            },
            {"role": "user", "content": json.dumps({"recipe": document.get("name"), "steps": originals}, ensure_ascii=False)},
        ],
        max_tokens=16000,
        reasoning_effort="low",
    )
    match = re.search(r"\{.*\}", response.choices[0].message.content or "", re.DOTALL)
    try:
        reworded = json.loads(match.group()).get("steps") if match else None
    except json.JSONDecodeError:
        reworded = None
    if not isinstance(reworded, list) or len(reworded) != len(originals):
        return steps, len(steps), response
    kept = 0
    for step, original, new in zip(steps, originals, reworded):
        if isinstance(new, str) and new.strip() and _numbers(new) == _numbers(original):
            step["instruction"] = new.strip()
        else:
            kept += 1
    return steps, kept, response


def estimate_weights(document: dict, model: str) -> tuple[dict[int, float], int | None, object]:
    """One call: grams for each ingredient that has none, and a serving count.

    Ingredients are numbered so answers can't be matched to the wrong line.
    """
    numbered, missing = [], []
    index = 0
    for component in document.get("components") or []:
        for ingredient in component.get("ingredients", []):
            index += 1
            known = ingredient.get("gram_amount")
            numbered.append(f"{index}. {_written_measure(ingredient)} {ingredient.get('name')}")
            if not known:
                missing.append(index)
    response = litellm_completion(
        model=model,
        messages=[
            {
                "role": "system",
                "content": (
                    "You estimate recipe weights. Reply with JSON only: "
                    '{"grams": {"<line number>": <grams>}, "servings": <whole number>}. '
                    "Estimate only the requested lines, for the measure written. Omit a line if the "
                    "amount cannot be judged, such as oil for deep frying. servings is how many "
                    "portions the finished recipe makes."
                ),
            },
            {
                "role": "user",
                "content": f"Recipe: {document.get('name')}\n" + "\n".join(numbered) + f"\n\nLines needing grams: {missing}",
            },
        ],
        max_tokens=4000,
        reasoning_effort="low",
    )
    text = response.choices[0].message.content or ""
    match = re.search(r"\{.*\}", text, re.DOTALL)
    data = json.loads(match.group()) if match else {}
    grams: dict[int, float] = {}
    for key, value in (data.get("grams") or {}).items():
        try:
            number, weight = int(key), float(value)
        except (TypeError, ValueError):
            continue
        if number in missing and 0 < weight < 20000:
            step = 0.5 if weight < 10 else 5
            grams[number] = max(0.5, int(weight / step + 0.5) * step)
    servings = data.get("servings")
    servings = int(servings) if isinstance(servings, (int, float)) and 0 < servings <= 200 else None
    return grams, servings, response


def add_weights(components: list[dict], grams: dict[int, float]) -> list[dict]:
    """Attach estimates beside the written measures, which stay as they were."""
    filled = deepcopy(components)
    index = 0
    for component in filled:
        for ingredient in component.get("ingredients", []):
            index += 1
            if index in grams and not ingredient.get("gram_amount"):
                ingredient["amount"] = ingredient["gram_amount"] = ingredient["gram_equivalent"] = grams[index]
                ingredient["unit"] = "g"
    return filled


def keep_written_recipe(crew_patch: dict, document: dict, grams: dict[int, float], servings: int | None) -> dict:
    """Reduce the crew's patch to gap-filling. Existing values always win."""
    patch = {key: crew_patch[key] for key in FILL_FIELDS if crew_patch.get(key) and not document.get(key)}
    if grams:
        patch["components"] = add_weights(document.get("components") or [], grams)
    if servings and not document.get("serving_count"):
        patch["serving_count"] = servings
    # One serving is the whole weight shared out, so per-serving nutrition matches the count.
    count = document.get("serving_count") or servings
    lines = [i for c in patch.get("components") or [] for i in c.get("ingredients", [])]
    weighed = [i["gram_amount"] for i in lines if i.get("gram_amount")]
    if count and lines and len(weighed) >= 0.8 * len(lines):
        patch["serving_size_amount"] = round(sum(weighed) / count)
    return patch
