"""Registry and maintenance boundary for the subscription and settings events."""
from . import feed_hosts, service_settings, feed_collector, history_store, history_search

EVENTS = {
    1027: service_settings.get_service_settings,
    1028: service_settings.save_service_settings,
    1029: feed_collector.list_feed_sources,
    1030: feed_collector.save_feed_source,
    1031: feed_collector.request_feed_refresh,
    1034: history_store.preview_history_import,
    1035: history_store.confirm_history_import,
    1036: history_search.search_history,
    1038: history_search.set_processed,
    1039: feed_collector.set_gap_reviewed,
    1040: feed_hosts.list_feed_hosts,
    1041: feed_hosts.save_feed_hosts,
}


def initialize_subscriptions(connection_factory):
    with connection_factory() as conn:
        cur = conn.cursor()
        for module in (service_settings, feed_hosts, feed_collector, history_store, history_search):
            module.init_schema(cur)
        cur.execute("INSERT IGNORE INTO schema_migrations(version) VALUES ('subscriptions_v1')")
        conn.commit()
    return True


def register_subscription_events(registry, api_event, deps):
    def wrap(fn):
        def dispatch(data, method='POST'):
            write = fn.__name__.startswith(('save_', 'confirm_', 'request_', 'set_'))
            lock = deps.db_maintenance_lock
            if write and not lock.acquire(blocking=False):
                return deps.json_error('正在维护或写入，请稍后再试', 409)
            try:
                return deps.jsonify(success=True, **fn(data))
            except (UnicodeError, OverflowError):
                return deps.json_error('输入编码或数值无效', 400)
            except ValueError as exc:
                return deps.json_error(str(exc), 400)
            except Exception as exc:
                deps.logger.error('%s failed (%s)', fn.__name__, type(exc).__name__)
                return deps.json_error('请求失败，状态未知，请稍后重试', 500)
            finally:
                if write:
                    lock.release()
        return dispatch

    for event_id, fn in EVENTS.items():
        registry[event_id] = api_event(fn.__name__, wrap(fn))
