(permissions_reference)=

# Permissions

```{note}
This document covers the internals of Wagtail's permissions system. You should read about [how Wagtail makes use of Django's permissions system](permissions_overview) first.

Please note that aside from the {func}`~wagtail.permissions.register_permission_policy` function, the APIs described in this document are considered internal and thus are not subject to our [](deprecation_policy).
```

At the basic level, Wagtail's permission system is implemented using a set of classes called "permission policies" that define the permission rules for a given Django model. Whenever a permission test is performed, a global registry is consulted to determine the permission policy instance to use for a given Django model. As such, any model managed within Wagtail should register a corresponding permission policy instance to the global registry.

Other supporting code (not documented here) is used by pages and snippets to cater for more specific permission checks needed by features such as publishing, locking, and workflows. As a result, the following should not be considered a comprehensive documentation of how Wagtail does permission checks.

## Permission policies

```{eval-rst}
.. autoclass:: wagtail.permission_policies.BasePermissionPolicy

   .. automethod:: get_all_permissions_for_user
   .. automethod:: get_cached_permissions_for_user
   .. automethod:: user_has_permission
   .. automethod:: user_has_any_permission
   .. automethod:: users_with_any_permission
   .. automethod:: users_with_permission
   .. automethod:: user_has_permission_for_instance
   .. automethod:: user_has_any_permission_for_instance
   .. automethod:: instances_user_has_any_permission_for
   .. automethod:: instances_user_has_permission_for
   .. automethod:: users_with_any_permission_for_instance
   .. automethod:: users_with_permission_for_instance

.. autoclass:: wagtail.permission_policies.BaseDjangoAuthPermissionPolicy

.. autoclass:: wagtail.permission_policies.ModelPermissionPolicy

.. autoclass:: wagtail.permission_policies.OwnershipPermissionPolicy

.. autoclass:: wagtail.permission_policies.collections.CollectionPermissionPolicy

.. autoclass:: wagtail.permission_policies.collections.CollectionOwnershipPermissionPolicy

.. autoclass:: wagtail.permission_policies.collections.CollectionManagementPermissionPolicy

.. autoclass:: wagtail.permission_policies.pages.PagePermissionPolicy

   .. automethod:: get_actions_for_instance

.. autoclass:: wagtail.permission_policies.sites.SitePermissionPolicy
```

## Permission policy registry

```{eval-rst}
.. autoclass:: wagtail.permissions.PolicyRegistry

   .. automethod:: get_by_type
   .. automethod:: get

.. autodata:: wagtail.permissions.policy_registry
```

Retrieving a permission policy for a given Django model class or instance can be done as below.

```py
from wagtail.permissions import policy_registry
from .models import MyModel

# With the model class
policy_registry.get_by_type(MyModel)
# With a model instance
policy_registry.get(MyModel.objects.first())
```

```{eval-rst}
.. autofunction:: wagtail.permissions.register_permission_policy
```

To register a permission policy for a model, call this function at the top of
the model app's `wagtail_hooks.py`.

```py
# wagtail_hooks.py
from wagtail.permissions import register_permission_policy
from .models import MyModel


register_permission_policy(MyModel)
...  # More customizations
```

Alternatively, you can also call the function from the
[`AppConfig.ready()`](django.apps.AppConfig.ready) method.

```py
# apps.py
class MyAppConfig(AppConfig):
    ...

    def ready(self):
        from wagtail.permissions import register_permission_policy
        from .models import MyModel

        register_permission_policy(MyModel)
```

```{note}
Currently, `register_permission_policy(MyModel)` is the only officially supported use case of this function.

You can register a custom permission policy instance for any model, including Wagtail's built-in models. Wagtail respects custom policies on a best-effort basis, as described in [](per_instance_permission_checks). Make sure your project has tests that cover your customizations, as upgrading Wagtail may change which policy methods are called in a given place.
```

(per_instance_permission_checks)=

## Per-instance permission checks

A custom permission policy can grant or deny an action on individual objects, by overriding the policy's instance methods. Wagtail calls these methods wherever it has an object at hand, for snippets, models registered with a `ModelViewSet`, pages, and Wagtail's built-in models such as images, documents and users.

### Where Wagtail calls each method

Wagtail uses three kinds of checks:

-   **Model-level** methods ({meth}`~wagtail.permission_policies.BasePermissionPolicy.user_has_permission` and {meth}`~wagtail.permission_policies.BasePermissionPolicy.user_has_any_permission`) answer "can the user do this to at least one object?". Wagtail uses them for menu items, create views, access to listing views, and checks where no object exists yet.
-   **Instance-level** methods ({meth}`~wagtail.permission_policies.BasePermissionPolicy.user_has_permission_for_instance` and {meth}`~wagtail.permission_policies.BasePermissionPolicy.user_has_any_permission_for_instance`) answer "can the user do this to this object?". Wagtail uses them for views that work on a single object (such as edit, delete, inspect, history, usage, preview and lock), the buttons shown for each row in a listing, the action menu, and actions such as publishing.
-   **Queryset** methods ({meth}`~wagtail.permission_policies.BasePermissionPolicy.instances_user_has_any_permission_for` and {meth}`~wagtail.permission_policies.BasePermissionPolicy.instances_user_has_permission_for`) return the objects the user can act on. Wagtail uses them for listings, the "select all" option of bulk actions, and the choice of parent pages when creating a page.

For pages, the instance-level checks go through `PagePermissionTester`, which gets its permissions from the page permission policy. See [](per_instance_permission_checks_pages).

### Writing a policy with instance checks

Keep the methods of your policy consistent with each other:

-   `user_has_permission(user, action)` must return `True` if the user can perform `action` on _any_ instance. Wagtail uses it as a gate before the instance checks, so if it returns `False`, the user won't reach the views where the instance methods are called.
-   Override both `user_has_permission_for_instance` and `user_has_any_permission_for_instance`. Wagtail calls either of them, and the built-in policies don't all delegate from one to the other in the same direction.
-   Override `instances_user_has_any_permission_for` so that it returns the same objects that the instance methods allow. Otherwise, a listing may show objects that the user can't open, or hide objects that they can. If the model is [searchable](wagtailsearch_indexing), the queryset must only filter on fields that are indexed with `index.FilterField`.
-   Instance checks run once for each row in a listing, so keep them cheap. Cache any data you need on the user object, and do the heavy lifting in `instances_user_has_any_permission_for`, which runs a single query.
-   The instance passed to a policy may be the object as stored in the database, or a draft built from its latest revision. Base your rules on data that isn't edited through revisions, such as the owner, the locale, a page's position in the tree, or related models. If a rule must use a field that is edited through revisions, override the model's {meth}`~wagtail.models.RevisionMixin.with_content_json` method to copy that field from the stored object.

A custom listing queryset takes the place of the policy's queryset. If you override {meth}`SnippetViewSet.get_queryset() <wagtail.snippets.views.snippets.SnippetViewSet.get_queryset>`, or set the `queryset` attribute of an `IndexView`, filter the queryset by permission yourself.

The following example only lets users work on events that belong to one of their teams:

```python
# models.py
from django.conf import settings
from django.db import models


class Team(models.Model):
    name = models.CharField(max_length=255)
    members = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name="teams")


class Event(models.Model):
    title = models.CharField(max_length=255)
    team = models.ForeignKey(Team, on_delete=models.PROTECT)
```

```python
# wagtail_hooks.py
from wagtail.permission_policies import ModelPermissionPolicy
from wagtail.permissions import register_permission_policy
from wagtail.snippets.models import register_snippet

from .models import Event


class TeamPermissionPolicy(ModelPermissionPolicy):
    def get_team_ids(self, user):
        if not hasattr(user, "_team_ids"):
            user._team_ids = set(user.teams.values_list("pk", flat=True))
        return user._team_ids

    def user_can_access(self, user, instance):
        return user.is_superuser or instance.team_id in self.get_team_ids(user)

    def user_has_permission_for_instance(self, user, action, instance):
        return self.user_has_permission(user, action) and self.user_can_access(
            user, instance
        )

    def user_has_any_permission_for_instance(self, user, actions, instance):
        return self.user_has_any_permission(user, actions) and self.user_can_access(
            user, instance
        )

    def instances_user_has_any_permission_for(self, user, actions):
        instances = super().instances_user_has_any_permission_for(user, actions)
        if user.is_superuser:
            return instances
        return instances.filter(team__in=self.get_team_ids(user))


register_permission_policy(Event, TeamPermissionPolicy(Event))
register_snippet(Event)
```

(per_instance_permission_checks_pages)=

### Pages

`PagePermissionTester` applies the rules that are specific to pages, such as workflows, locking, and moving or copying pages. It gets the actions that a user holds on a page from {meth}`PagePermissionPolicy.get_actions_for_instance() <wagtail.permission_policies.pages.PagePermissionPolicy.get_actions_for_instance>`. To change what a user can do on a page, override that method and `instances_user_has_any_permission_for` in a subclass of `PagePermissionPolicy`, then register it for the `Page` model.

The following example only lets users work on pages in the locales they have been assigned to:

```python
# wagtail_hooks.py
from wagtail.models import Page
from wagtail.permission_policies.pages import PagePermissionPolicy
from wagtail.permissions import register_permission_policy


class LocalePagePermissionPolicy(PagePermissionPolicy):
    def get_locale_ids(self, user):
        if not hasattr(user, "_locale_ids"):
            user._locale_ids = set(user.locales.values_list("pk", flat=True))
        return user._locale_ids

    def get_actions_for_instance(self, user, instance):
        actions = super().get_actions_for_instance(user, instance)
        if user.is_superuser or instance.locale_id in self.get_locale_ids(user):
            return actions
        return set()

    def instances_user_has_any_permission_for(self, user, actions):
        instances = super().instances_user_has_any_permission_for(user, actions)
        if user.is_superuser:
            return instances
        return instances.filter(locale__in=self.get_locale_ids(user))


register_permission_policy(Page, LocalePagePermissionPolicy())
```

Here, `user.locales` stands for a relation that your project defines between users and locales.

Keep the following in mind when writing a page permission policy:

-   A user with the `add` permission can edit the pages they own. To stop a user from editing a page, remove both `change` and `add` from the actions.
-   Superusers bypass most checks in `PagePermissionTester`, so a custom policy can't restrict them, except for locking.
-   If your policy changes what `get_all_permissions_for_user` returns, set a different `permission_cache_name` on it. The permission cache is stored on the user object, and is shared with the default page permission policy.

### Known limitations

-   Snippet choosers, and other choosers built with {class}`~wagtail.admin.viewsets.chooser.ChooserViewSet`, list all instances of the model. They don't use the permission policy to filter them. This may change in a future release, see [this issue](https://github.com/wagtail/wagtail/issues/14272).
-   Audit log entries are filtered using Django's model permissions, not the permission policy. A user who has any permission on a model can see the log entries of all its instances.
-   [API v3](api_v3) applies the changes in an update or publish request before it checks the permission. A rule based on a field that the request can change may be bypassed.
