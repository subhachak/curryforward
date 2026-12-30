from app import enrich
from app.enrich import add_weights, keep_written_recipe, recipe_as_prompt

DOC = {
    "name": "Family Kosha",
    "components": [{"component_name": "main", "ingredients": [
        {"name": "Mustard oil", "gram_amount": None, "display_unit": "cup",
         "unit_options": [{"amount": 1, "unit": "cup"}]},
        {"name": "Mutton", "gram_amount": 900.0, "unit_options": []},
    ]}],
    "steps": [{"instruction": "Marinate overnight."}],
    "intro": None,
    "tips": ["Mine"],
    "serving_count": 5,
}


def test_prompt_carries_the_written_recipe():
    prompt = recipe_as_prompt(DOC)
    assert "1 cup Mustard oil" in prompt and "Marinate overnight." in prompt


def test_crew_cannot_replace_ingredients_steps_name_or_existing_values():
    crew = {"name": "Generic", "components": [], "steps": [{"instruction": "Other"}],
            "intro": "New intro", "tips": ["Theirs"]}
    assert keep_written_recipe(crew, DOC, {}, 8) == {"intro": "New intro"}


def test_weights_fill_only_blank_lines_and_keep_written_measures():
    filled = add_weights(DOC["components"], {1: 220.0, 2: 5.0})[0]["ingredients"]
    assert filled[0]["gram_amount"] == 220.0 and filled[0]["unit_options"] == [{"amount": 1, "unit": "cup"}]
    assert filled[1]["gram_amount"] == 900.0
    assert DOC["components"][0]["ingredients"][0]["gram_amount"] is None


def _reply(monkeypatch, content):
    message = type("M", (), {"content": content})
    response = type("R", (), {"choices": [type("C", (), {"message": message})]})
    monkeypatch.setattr(enrich, "litellm_completion", lambda **_: response)


STEPS = {"name": "x", "steps": [{"instruction": "bake 30 min at 350F", "image_url": "a.jpg"}, {"instruction": "cool it"}]}


def test_reword_keeps_count_images_and_numbers(monkeypatch):
    _reply(monkeypatch, '{"steps": ["Bake for 25 min at 350F.", "Let it cool."]}')
    steps, kept, _ = enrich.reword_steps(STEPS, "m")
    assert [s["instruction"] for s in steps] == ["bake 30 min at 350F", "Let it cool."]
    assert kept == 1 and steps[0]["image_url"] == "a.jpg"


def test_reword_is_ignored_when_step_count_differs(monkeypatch):
    _reply(monkeypatch, '{"steps": ["Bake 30 min at 350F, then cool."]}')
    steps, kept, _ = enrich.reword_steps(STEPS, "m")
    assert steps == STEPS["steps"] and kept == 2
