from django.apps import apps
from django.core import checks
from django.db import models
from django.test import TestCase
from django.test.utils import isolate_apps
from modelcluster.fields import ParentalKey
from modelcluster.models import ClusterableModel

from wagtail.models import DraftStateMixin, RevisionMixin


class TestDraftStateMixin(TestCase):
    def tearDown(self):
        # Unregister the models from the overall model registry
        # so that it doesn't break tests elsewhere.
        # We can probably replace this with Django's @isolate_apps decorator.
        for package in ("wagtailcore", "wagtail.tests"):
            try:
                for model in (
                    "draftstatewithoutrevisionmodel",
                    "draftstateincorrectrevisionmodel",
                    "draftstatewithrevisionmodel",
                ):
                    del apps.all_models[package][model]
            except KeyError:
                pass
        apps.clear_cache()

    def test_missing_revision_mixin(self):
        class DraftStateWithoutRevisionModel(DraftStateMixin, models.Model):
            pass

        self.assertEqual(
            DraftStateWithoutRevisionModel.check(),
            [
                checks.Error(
                    "DraftStateMixin requires RevisionMixin to be applied after DraftStateMixin.",
                    hint="Add RevisionMixin to the model's base classes after DraftStateMixin.",
                    obj=DraftStateWithoutRevisionModel,
                    id="wagtailcore.E004",
                )
            ],
        )

    def test_incorrect_revision_mixin_order(self):
        class DraftStateIncorrectRevisionModel(
            RevisionMixin, DraftStateMixin, models.Model
        ):
            pass

        self.assertEqual(
            DraftStateIncorrectRevisionModel.check(),
            [
                checks.Error(
                    "DraftStateMixin requires RevisionMixin to be applied after DraftStateMixin.",
                    hint="Add RevisionMixin to the model's base classes after DraftStateMixin.",
                    obj=DraftStateIncorrectRevisionModel,
                    id="wagtailcore.E004",
                )
            ],
        )

    def test_correct_model(self):
        class DraftStateWithRevisionModel(DraftStateMixin, RevisionMixin, models.Model):
            pass

        self.assertEqual(DraftStateWithRevisionModel.check(), [])


@isolate_apps("wagtail")
class TestMultipleParentalKeysCheck(TestCase):
    def test_child_with_multiple_parental_keys(self):
        class Draft(DraftStateMixin, RevisionMixin, ClusterableModel):
            pass

        class OtherParent(ClusterableModel):
            pass

        class Child(models.Model):
            draft = ParentalKey(
                Draft, on_delete=models.CASCADE, related_name="children"
            )
            other = ParentalKey(
                OtherParent, on_delete=models.CASCADE, related_name="children"
            )

        warning = Draft._check_multiple_parental_keys_on_children()

        expected_warning = [
            checks.Warning(
                "wagtailcore.Draft has draft state enabled but its child model "
                "wagtailcore.Child has more than one ParentalKey.",
                hint="Child relations may be deleted when saving a draft. Use a "
                "ForeignKey instead of ParentalKey for all but one of: draft, other.",
                obj=Child._meta.get_field("draft"),
                id="wagtailcore.W002",
            )
        ]

        self.assertEqual(warning, expected_warning)
