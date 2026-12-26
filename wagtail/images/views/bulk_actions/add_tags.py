from django import forms
from django.utils.translation import gettext_lazy as _
from django.utils.translation import ngettext

from wagtail.admin.forms.tags import TagField
from wagtail.images import get_image_model
from wagtail.images.views.bulk_actions.image_bulk_action import ImageBulkAction


class TagForm(forms.Form):
    tags = TagField(
        label=_("Tags"),
        tag_model=get_image_model()._meta.get_field("tags").related_model,
    )


class AddTagsBulkAction(ImageBulkAction):
    display_name = _("Tag")
    action_type = "add_tags"
    aria_label = _("Add tags to the selected images")
    template_name = "wagtailimages/bulk_actions/confirm_bulk_add_tags.html"
    action_priority = 20
    form_class = TagForm

    def check_perm(self, image):
        return self.permission_policy.user_has_permission_for_instance(
            self.request.user, "change", image
        )

    def get_execution_context(self):
        return {"tags": self.cleaned_form.cleaned_data["tags"]}

    @classmethod
    def execute_action(cls, images, tags=None, **kwargs):
        num_parent_objects = 0
        if not tags:
            return
        for image in images:
            num_parent_objects += 1
            image.tags.add(*tags)
        return num_parent_objects, 0

    def get_success_message(self, num_parent_objects, num_child_objects):
        return ngettext(
            "New tags have been added to %(num_parent_objects)d image",
            "New tags have been added to %(num_parent_objects)d images",
            num_parent_objects,
        ) % {"num_parent_objects": num_parent_objects}
