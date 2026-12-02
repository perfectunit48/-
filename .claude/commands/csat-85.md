---
description: ECC 스킬(iterative-retrieval, eval-harness, verification-loop)을 순차 호출하여 수능 1컷 80중반 모의고사를 출제합니다.
allowed-tools: Skill, Read, Write, Edit, Bash, Glob, Grep
---

# 수능 1컷 85점 모의고사 출제 파이프라인

당신은 반드시 아래 4단계 워크플로우를 **순서대로** 실행해야 합니다. 각 단계에서 지정된 ECC 스킬을 `Skill` 도구를 통해 명시적으로 로드한 뒤 그 지침을 따르십시오.

## Step 1: 기출 자료 분석 (`ecc:iterative-retrieval` 호출)
- `Skill` 도구를 호출하여 `ecc:iterative-retrieval` 스킬을 로드하십시오.
- 로드된 스킬의 절차에 따라 현재 프로젝트 내 기출문제 및 개념 자료($ARGUMENTS)를 점진적으로 탐색하고 출제 핵심 포인트를 추출하십시오.

## Step 2: 문항 초안 출제
- 추출된 포인트를 바탕으로 **@.claude/rubrics/csat-85.md**의 난이도 및 배점 기준에 맞춰 모의고사 문항과 상세 해설을 작성하십시오.

## Step 3: 난이도 루브릭 평가 (`ecc:eval-harness` 호출)
- `Skill` 도구를 호출하여 `ecc:eval-harness` 스킬을 로드하십시오.
- **@.claude/rubrics/csat-85.md**를 평가 기준(Pass/Fail)으로 삼아 생성된 문항 세트를 채점하고, 1컷 84~86점 수준에 미달하는 문항을 식별하십시오.

## Step 4: 무결성 및 오답 검증 (`ecc:verification-loop` 호출)
- `Skill` 도구를 호출하여 `ecc:verification-loop` 스킬을 로드하십시오.
- 복수 정답 여부, 계산/논리 오류, 오답 선지의 매력도를 검증하고, **모든 기준을 Pass할 때까지 Step 2~4를 반복 수정**한 뒤 최종 결과물을 `output_exam.md`에 저장하십시오.
