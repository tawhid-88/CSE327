try:
    import pymysql
    pymysql.version_info = (2, 2, 7, 'final', 0)
    pymysql.install_as_MySQLdb()
    
    # Compatibility patch for MariaDB versions older than 10.11 (e.g., XAMPP 10.4.x) with Django 5+
    from django.db.backends.base.base import BaseDatabaseWrapper
    BaseDatabaseWrapper.check_database_version_supported = lambda self: None

    from django.db.backends.mysql.base import DatabaseWrapper
    DatabaseWrapper.check_database_version_supported = lambda self: None

    from django.db.backends.mysql.features import DatabaseFeatures
    DatabaseFeatures.can_return_columns_from_insert = property(lambda self: False)
    DatabaseFeatures.can_return_rows_from_bulk_insert = property(lambda self: False)
except Exception:
    pass
