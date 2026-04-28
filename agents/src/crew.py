"""
CrewAI crew definition for Trip Planner.

Three agents work sequentially:
  1. Curator  — discovers POIs with Mapbox search tools (no Skills: exploratory, speed matters)
  2. Planner  — calculates routes and schedules (has Mapbox Agent Skills for precision)
  3. Writer   — generates cinematic descriptions and produces the final Trip JSON (no tools)

Why Skills are Planner-only:
  - Skills contain tool-selection rules and API cost patterns — useful when making
    precise, multi-step Directions calls and food-stop insertions.
  - Adding RAG overhead to the Curator would slow down exploration without benefit;
    Curator's job is broad discovery, not precision optimization.
"""

import os
from pathlib import Path

from crewai import Agent, Crew, LLM, Process, Task
from crewai.knowledge.source.string_knowledge_source import StringKnowledgeSource
from crewai.project import CrewBase, agent, crew, task

from src.tools import (
    MapboxDirectionsTool,
    MapboxPoiSearchTool,
    MapboxSearchTool,
)

# crew.py は agents/src/crew.py なので3階層上がプロジェクトルート
# `npx skills add mapbox/mapbox-agent-skills` でインストールされた Skills を読み込む
_PROJECT_ROOT = Path(__file__).parent.parent.parent
_SKILLS_DIR = _PROJECT_ROOT / ".claude" / "skills"

_PLANNER_SKILLS = [
    "mapbox-search-patterns",       # 検索ツール選択・空間フィルター・リカバリー
    "mapbox-mcp-runtime-patterns",  # MCPツールのオフライン/APIコスト判断
]

_ONNX_EMBEDDER = {"provider": "onnx", "config": {}}


def _build_knowledge_sources() -> list[StringKnowledgeSource]:
    """インストール済みの Mapbox Agent Skills から KnowledgeSource を生成する。

    SKILL.md（ルール・判断基準）と AGENTS.md（実装コード例）の両方を読み込む。
    TextFileKnowledgeSource に絶対パスを渡すと CrewAI が先頭に knowledge/ を
    付加してしまうため、ファイルを自前で読み込んで StringKnowledgeSource に渡す。
    """
    import sys
    sources = []
    for skill_name in _PLANNER_SKILLS:
        for filename in ("SKILL.md", "AGENTS.md"):
            skill_path = _SKILLS_DIR / skill_name / filename
            if skill_path.exists():
                content = skill_path.read_text(encoding="utf-8")
                sources.append(StringKnowledgeSource(content=content))
            else:
                print(f"[crew] Warning: Skills file not found: {skill_path}", file=sys.stderr)
    return sources


@CrewBase
class TripPlannerCrew:
    """Sequential pipeline: Curator → Planner → Writer"""

    agents_config = "../config/agents.yaml"
    tasks_config = "../config/tasks.yaml"

    def _llm(self) -> LLM:
        return LLM(
            model="anthropic/claude-haiku-4-5-20251001",
            api_key=os.environ["ANTHROPIC_API_KEY"],
            max_tokens=8000,
        )

    # ------------------------------------------------------------------
    # Agents
    # ------------------------------------------------------------------

    @agent
    def curator(self) -> Agent:
        # No Knowledge Sources: Curator explores broadly and needs to be fast.
        return Agent(
            config=self.agents_config["curator"],
            tools=[
                MapboxSearchTool(),
                MapboxPoiSearchTool(),
            ],
            llm=self._llm(),
            max_iter=20,
        )

    @agent
    def planner(self) -> Agent:
        knowledge_sources = _build_knowledge_sources()
        return Agent(
            config=self.agents_config["planner"],
            tools=[
                MapboxSearchTool(),
                MapboxPoiSearchTool(),
                MapboxDirectionsTool(),
            ],
            llm=self._llm(),
            max_iter=40,
            knowledge_sources=knowledge_sources or None,
            embedder=_ONNX_EMBEDDER if knowledge_sources else None,
        )

    @agent
    def writer(self) -> Agent:
        return Agent(
            config=self.agents_config["writer"],
            tools=[],
            llm=self._llm(),
        )

    # ------------------------------------------------------------------
    # Tasks
    # ------------------------------------------------------------------

    @task
    def search_pois(self) -> Task:
        return Task(config=self.tasks_config["search_pois"])

    @task
    def plan_route(self) -> Task:
        return Task(config=self.tasks_config["plan_route"])

    @task
    def write_stories(self) -> Task:
        return Task(config=self.tasks_config["write_stories"])

    # ------------------------------------------------------------------
    # Crew
    # ------------------------------------------------------------------

    @crew
    def crew(self) -> Crew:
        return Crew(
            agents=self.agents,
            tasks=self.tasks,
            process=Process.sequential,
            verbose=True,
        )
