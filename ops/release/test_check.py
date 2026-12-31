import json
import unittest
from concurrent.futures import Future
from contextlib import redirect_stdout
from io import StringIO
from unittest.mock import patch

import check


NEW = '254b9ad2-bb28-4af2-aa6a-f65d97b0ea42'
OLD = '5f018731-cabe-4065-8d93-7eb1a4f8634d'


class Edge:
    def __init__(self, home, manifest):
        self.responses = {'/': iter(home), '/_nuxt/builds/latest.json': iter(manifest)}
        self.paths = []

    def submit(self, fn, path):
        self.paths.append(path)
        value = next(self.responses[path])
        text = f'<script>window.config={{buildId:"{value}"}}</script>' if path == '/' else json.dumps({'id': value})
        result = Future()
        result.set_result(text.encode())
        return result

    def verify(self):
        return check.live_build(self, self.submit(check.get, '/_nuxt/builds/latest.json'),
                                self.submit(check.get, '/'), NEW)


class ReleasePropagation(unittest.TestCase):
    def test_both_live_urls_must_match_in_the_same_attempt(self):
        cases = [
            ([NEW], [NEW], []),
            ([OLD, NEW], [NEW, NEW], [10]),
            ([NEW, OLD, NEW], [OLD, NEW, NEW], [10, 25]),
            ([OLD, OLD, OLD, NEW], [OLD, NEW, NEW, NEW], [10, 25, 40]),
        ]
        for homes, manifests, waits in cases:
            with self.subTest(waits=waits), patch.object(check.time, 'sleep') as sleep, redirect_stdout(StringIO()) as log:
                edge = Edge(homes, manifests)
                self.assertIn(NEW, edge.verify())
                self.assertEqual(edge.paths, ['/_nuxt/builds/latest.json', '/'] * len(homes))
                self.assertEqual([call.args[0] for call in sleep.call_args_list], waits)
                self.assertEqual(log.getvalue(), '')

    def test_persistent_mismatch_reports_actual_and_expected_only_after_final_attempt(self):
        for homes, manifests in [([OLD] * 4, [NEW] * 4), ([NEW] * 4, [OLD] * 4)]:
            with self.subTest(home=homes[0]), patch.object(check.time, 'sleep') as sleep, redirect_stdout(StringIO()) as log:
                with self.assertRaisesRegex(RuntimeError, f'已重试 3 次.*{NEW}.*{OLD}') as failure:
                    Edge(homes, manifests).verify()
                self.assertIn(f'首页 {homes[-1]}，构建清单 {manifests[-1]}', str(failure.exception))
                self.assertEqual([call.args[0] for call in sleep.call_args_list], [10, 25, 40])
                self.assertEqual(log.getvalue(), '')


if __name__ == '__main__':
    unittest.main()
