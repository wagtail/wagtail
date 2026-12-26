from django.core.exceptions import PermissionDenied
from django.db import transaction

from wagtail.actions.base import BaseAction
from wagtail.coreutils import find_available_slug
from wagtail.models.copying import _copy
from wagtail.signals import copy_for_translation_done


class ParentNotTranslatedError(Exception):
    """
    Raised when a call to Page.copy_for_translation is made but the
    parent page is not translated and copy_parents is False.
    """

    pass


class CopyForTranslationPermissionError(PermissionDenied):
    """
    Raised when the object translation copy cannot be performed due to insufficient permissions.
    """

    pass


class CopyPageForTranslationPermissionError(CopyForTranslationPermissionError):
    pass


class CopyPageForTranslationAction(BaseAction):
    """
    Creates a copy of this page in the specified locale.

    The new page will be created in draft as a child of this page's translated
    parent.

    For example, if you are translating a blog post from English into French,
    this method will look for the French version of the blog index and create
    the French translation of the blog post under that.

    If this page's parent is not translated into the locale, then a ``ParentNotTranslatedError``
    is raised. You can circumvent this error by passing ``copy_parents=True`` which
    copies any parents that are not translated yet.

    The ``exclude_fields`` parameter can be used to set any fields to a blank value
    in the copy.

    Note that this method calls the ``.copy()`` method internally so any fields that
    are excluded in ``.exclude_fields_in_copy`` will be excluded from the translation.
    """

    action_name = "copy_for_translation"
    permission_error_class = CopyPageForTranslationPermissionError

    def __init__(
        self,
        page,
        locale,
        copy_parents=False,
        alias=False,
        exclude_fields=None,
        user=None,
        include_subtree=False,
    ):
        super().__init__(page, user=user)
        self.page = page
        self.locale = locale
        self.copy_parents = copy_parents
        self.alias = alias
        self.exclude_fields = exclude_fields
        self.user = user
        self.include_subtree = include_subtree

    def check(self, skip_permission_checks=False):
        # Permission checks
        if self.user and not skip_permission_checks:
            if not (
                self.user.has_perms(["simple_translation.submit_translation"])
                and self.page.permissions_for_user(self.user).can_copy(
                    recursive=self.include_subtree
                )
            ):
                if self.include_subtree:
                    raise CopyPageForTranslationPermissionError(
                        "You do not have permission to submit a translation for this page and its descendants."
                    )
                else:
                    raise CopyPageForTranslationPermissionError(
                        "You do not have permission to submit a translation for this page."
                    )

        if self.user and not skip_permission_checks and self.copy_parents:
            ancestors = (
                self.page.get_ancestors(inclusive=False)
                .exclude(depth=1)
                .order_by("-depth")
            )
            for ancestor in ancestors:
                try:
                    ancestor.get_translation(self.locale)
                    break  # stop at the first translated ancestor
                except ancestor.__class__.DoesNotExist:
                    if not ancestor.permissions_for_user(self.user).can_edit():
                        raise CopyPageForTranslationPermissionError(
                            "You do not have permission to copy the parent pages for translation."
                        ) from None

    def walk(self, current_page):
        for child_page in current_page.get_children():
            translated_page = self._copy_for_translation(
                child_page
                if child_page.live
                else child_page.get_latest_revision_as_object(),
                self.locale,
                self.copy_parents,
                self.alias,
                self.exclude_fields,
            )

            copy_for_translation_done.send(
                sender=self.__class__,
                source_obj=child_page.specific,
                target_obj=translated_page,
            )

            self.walk(child_page)

    @transaction.atomic
    def _copy_for_translation(self, page, locale, copy_parents, alias, exclude_fields):
        # Find the translated version of the parent page to create the new page under
        parent = page.get_parent().specific
        slug = page.slug

        if not parent.is_root():
            try:
                translated_parent = parent.get_translation(locale)
            except parent.__class__.DoesNotExist as e:
                if not copy_parents:
                    raise ParentNotTranslatedError(
                        f"Parent page '{parent.title}' is not translated."
                    ) from e

                translated_parent = parent.copy_for_translation(
                    locale, copy_parents=True, alias=True
                )
        else:
            # Don't duplicate the root page for translation. Create new locale as a sibling
            translated_parent = parent

            # Append language code to slug as the new page
            # will be created in the same section as the existing one
            slug += "-" + locale.language_code

        # Find available slug for new page
        slug = find_available_slug(translated_parent, slug)

        if alias:
            return page.create_alias(
                parent=translated_parent,
                update_slug=slug,
                update_locale=locale,
                reset_translation_key=False,
            )

        else:
            # Update locale on translatable child objects as well, including
            # children nested inside child relations, which are not passed to
            # process_child_object individually.
            def process_child_object(
                original_page, page_copy, child_relation, child_object
            ):
                from modelcluster.fields import ParentalKey
                from modelcluster.models import ClusterableModel

                from wagtail.models import TranslatableMixin

                def set_locale_recursive(obj):
                    if isinstance(obj, TranslatableMixin):
                        obj.locale = locale
                    if isinstance(obj, ClusterableModel):
                        for relation in obj._meta.related_objects:
                            if isinstance(relation.field, ParentalKey):
                                for child in getattr(
                                    obj, relation.get_accessor_name()
                                ).all():
                                    set_locale_recursive(child)

                set_locale_recursive(child_object)

            return page.copy(
                to=translated_parent,
                update_attrs={
                    "locale": locale,
                    "slug": slug,
                },
                copy_revisions=False,
                keep_live=False,
                reset_translation_key=False,
                process_child_object=process_child_object,
                exclude_fields=exclude_fields,
                log_action="wagtail.copy_for_translation",
            )

    def execute(self, skip_permission_checks=False):
        self.check(skip_permission_checks=skip_permission_checks)

        translated_page = self._copy_for_translation(
            self.page if self.page.live else self.page.get_latest_revision_as_object(),
            self.locale,
            self.copy_parents,
            self.alias,
            self.exclude_fields,
        )

        copy_for_translation_done.send(
            sender=self.__class__,
            source_obj=self.page,
            target_obj=translated_page,
        )

        if self.include_subtree:
            self.walk(self.page)

        return translated_page


class CopyForTranslationAction(BaseAction):
    """
    Creates a copy of this object in the specified locale.

    The ``exclude_fields`` parameter can be used to set any fields to a blank value
    in the copy.
    """

    action_name = "copy_for_translation"
    permission_policy_action = "change"
    permission_error_class = CopyForTranslationPermissionError

    def __init__(
        self,
        object,
        locale,
        exclude_fields=None,
        user=None,
    ):
        super().__init__(object, user=user)
        self.object = object
        self.locale = locale
        self.exclude_fields = exclude_fields

    def user_has_permission(self):
        # Use instance-level `change` via permission policy, and the global `submit_translation`.
        return super().user_has_permission() and self.user.has_perms(
            ["simple_translation.submit_translation"]
        )

    def check(self, skip_permission_checks=False):
        # Permission checks
        if self.user and not skip_permission_checks and not self.user_has_permission():
            raise self.permission_error_class(
                "You do not have permission to submit a translation for this object."
            )

    @transaction.atomic
    def _copy_for_translation(self, object, locale, exclude_fields=None):
        from modelcluster.fields import ParentalKey
        from modelcluster.models import ClusterableModel

        from wagtail.models import DraftStateMixin, TranslatableMixin

        # Make sure the copy includes the latest changes, including draft
        if isinstance(object, DraftStateMixin):
            object = object.get_latest_revision_as_object()

        exclude_fields = (
            getattr(object, "default_exclude_fields_in_copy", [])
            + getattr(object, "exclude_fields_in_copy", [])
            + (exclude_fields or [])
        )
        translated, child_object_map = _copy(object, exclude_fields=exclude_fields)
        translated.locale = locale

        # Update locale on this object and any nested translatable child objects.
        # Note: If this is not a subclass of ClusterableModel, there will be no
        # child objects to update. Children of children are not included in
        # child_object_map, so walk the whole copied tree to retarget them too.

        def set_locale_recursive(obj):
            if isinstance(obj, TranslatableMixin):
                obj.locale = locale
            if isinstance(obj, ClusterableModel):
                for relation in obj._meta.related_objects:
                    if isinstance(relation.field, ParentalKey):
                        for child in getattr(obj, relation.get_accessor_name()).all():
                            set_locale_recursive(child)

        set_locale_recursive(translated)

        return translated

    def execute(self, skip_permission_checks=False):
        self.check(skip_permission_checks=skip_permission_checks)

        translated_object = self._copy_for_translation(
            self.object, self.locale, self.exclude_fields
        )

        copy_for_translation_done.send(
            sender=self.__class__,
            source_obj=self.object,
            target_obj=translated_object,
        )

        return translated_object
