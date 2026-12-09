from django.apps import AppConfig, apps


class NotificationsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'notifications'

    def ready(self):
        if apps.is_installed('calendar_sync'):
            from .calendar_hook import connect
            connect()
