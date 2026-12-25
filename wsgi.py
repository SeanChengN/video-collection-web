from app import app, initialize_application, DB_MAINTENANCE_LOCK, feed_collector


if not initialize_application(startup_debug_enabled=False):
    raise RuntimeError('Application initialization failed')


feed_collector.start_collector(DB_MAINTENANCE_LOCK)
application = app
