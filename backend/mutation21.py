"""#21 mutation test：证明测试真能抓住关键规则被破坏。
每条变异：备份原始字节 -> 写入变异 -> grep 当庭确认 -> 跑测试(timeout) -> 断言 FAIL>0 -> 还原 -> 断言回绿。
"""
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
TARGET = os.path.join(ROOT, "member.mjs")
TESTS = os.path.join(ROOT, "member-tests.mjs")
ORIGINAL = open(TARGET, "rb").read()
TEXT = ORIGINAL.decode("utf-8")

MUTATIONS = [
    ("授权发送前重查被去掉", "if (!current.granted || current.version !== msg.consentVersion) {",
     "if (false) {", "排队后退订"),
    ("券条件更新被去掉", "ok(coupon.status === 'available' && coupon.year === Number(now.slice(0, 4)), 'coupon_unavailable');",
     "ok(true, 'coupon_unavailable');", "B01–B21"),
    ("积分向下取整改成四舍五入", "const pointsFor = (netCents) => Math.floor(netCents / 100);",
     "const pointsFor = (netCents) => Math.round(netCents / 100);", "积分取整"),
    ("复购人数阈值 >=2 改成 >=1", "const numerator = [...counts.values()].filter((n) => n >= 2).length;",
     "const numerator = [...counts.values()].filter((n) => n >= 1).length;", "历史基线"),
]

ENV = dict(os.environ)


def run_tests():
    return subprocess.run(
        [sys.executable, "-c", "import subprocess,sys; r=subprocess.run(['node','--test',sys.argv[1]],cwd=sys.argv[2]); sys.exit(r.returncode)", TESTS, ROOT],
        env=ENV, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120,
    )


def fail_count(result):
    blob = (result.stdout or "") + (result.stderr or "")
    return blob.count("✖") + blob.count("fail ") + blob.count("✖ failing")


def restore():
    with open(TARGET, "wb") as f:
        f.write(ORIGINAL)


try:
    base = run_tests()
    print("BASELINE rc=%d" % base.returncode)
    assert base.returncode == 0, "基线必须全绿，否则 mutation 判定无意义"
    results = []
    for name, old, new, evidence in MUTATIONS:
        assert TEXT.count(old) == 1, "变异点不唯一: %s (count=%d)" % (name, TEXT.count(old))
        mutated = TEXT.replace(old, new, 1)
        with open(TARGET, "wb") as f:
            f.write(mutated.encode("utf-8"))
        grep_line = next((ln.strip() for ln in mutated.splitlines() if new in ln), "(not found)")
        print("\n=== MUTATION: %s ===" % name)
        print("GREP: " + grep_line[:150])
        try:
            r = run_tests()
            killed = r.returncode != 0 and fail_count(r) > 0
            print("TEST rc=%d fails=%d killed=%s" % (r.returncode, fail_count(r), killed))
        except subprocess.TimeoutExpired:
            killed = True
            print("TEST TIMEOUT -> killed=True (kill 永久轮询类变异)")
        finally:
            restore()
        after = run_tests()
        print("RESTORED rc=%d" % after.returncode)
        assert after.returncode == 0, "还原后未回绿，源文件可能损坏"
        results.append((name, killed, evidence))
        assert killed, "变异未被杀死: %s（测试对该规则无效）" % name
    print("\n=== SUMMARY ===")
    for name, killed, evidence in results:
        print("%-28s killed=%s  evidence=%s" % (name, killed, evidence))
    print("ALL %d MUTATIONS KILLED" % len(results))
finally:
    restore()
