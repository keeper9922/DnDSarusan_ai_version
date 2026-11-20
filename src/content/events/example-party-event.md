---
title: Падение правителя города-примера
date: { year: 1200, month: 3, day: 1 }
scope: global
origin: party
causedBy: [example-party]
session: example-party/01
locations: [example-city]
npcs: [example-npc]
factions: [example-faction]
consequences:
  - { target: npcs/example-npc, field: status, value: dead }
  - { target: factions/example-faction, field: status, value: weakened }
  - { target: locations/example-city, field: controlledBy, value: none, note: Безвластие }
draft: true
---

Событие, вызванное игроками. Тип scope: global означает, что последствия
действуют для всех команд, играющих после этой даты.
