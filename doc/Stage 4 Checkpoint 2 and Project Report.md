# Stage 4: Checkpoint 2 and Project Report (30%)

In the previous stages, the team designed the application's database. In Stage 4, connect that database to the front end, complete the application interface, implement advanced database features, and add a creative component.

Continue using the same database developed in Stage 3, or an improved version of it. The application should be designed for its intended users and should be useful, realistic, and distinctive. The interface does not need to be elaborate; grading focuses on functionality and database integration.

## Stage 4 Components

- **Checkpoint 2:** 25% of the Stage 4 grade
- **Project report:** 3% of the Stage 4 grade
- **Project video:** 2% of the Stage 4 grade

## 1. Application Requirements

- Develop a complete application with **Create, Read, Update, and Delete (CRUD)** operations as outlined in the proposal. CRUD must be implemented for at least one table other than the user-login table.
- Implement **keyword search** that accepts user input and displays the matching results in the interface.

## 2. Advanced Database Features

Implement database features in SQL and make them accessible through the front end:

- Transactions
- Stored procedure(s)
- Trigger(s)
- Constraints

Do not implement these required database features using an Object-Relational Mapper (ORM). **Use of an ORM results in a zero for this stage.**

### Transaction

The transaction must be functional, use the correct isolation level, have application utility, and include at least two advanced queries. An advanced query must use at least two of these SQL concepts:

- Joins across multiple relations
- Set operators
- Aggregation using `GROUP BY`
- Subqueries that cannot be easily replaced by a join

### Stored procedure

The stored procedure must be functional, useful to the application, and include at least two advanced queries. Control structures are required; cursors are optional.

### Trigger

Implement a functioning trigger that includes an event, a condition (such as an `IF` statement), and an action (`UPDATE`, `INSERT`, or `DELETE`). The trigger should enhance the application.

### Constraints

Primary keys and foreign keys satisfy the basic constraint requirement. Additional attribute-level, tuple-level, and assertion constraints are encouraged.

## 3. Extra Credit

- **GCP hosting (+1%):** Host both the application and the database on GCP. Hosting only one does not qualify.
- **Creative component (up to +2%):** Develop a creative, application-relevant feature, such as an interactive visualization or a machine-learning recommendation. The feature should involve complex, sophisticated development beyond merely using existing libraries.

## 4. Checkpoint 2 Demonstration

Each team will sign up for a demo slot with its project TA. More details about signup will be posted as demos approach. **All team members must attend.** Missing the demo slot results in a grade of zero for the absent student; other accommodations follow the course syllabus.

The demo should thoroughly cover:

- The application's purpose
- User interaction and application design choices
- The advanced database program choices and the value of the creative component
- Challenges encountered, deviations from the original design, and plans for improvement
- Potential NoSQL integration

The code deadline is before the demos so every team has the same amount of work time. The code presented at the demo must be the same code submitted on Canvas by the deadline. Changes made after the deadline will not be graded. **Do not make database changes after the deadline.**

## 5. Project Report

Submit a project reflection report. Address each of the following:

1. If the final project differs from the Stage 1 proposal, describe how its direction changed.
2. Discuss what the application achieved or failed to achieve in terms of usefulness.
3. Describe any changes to the schema or the source of the application's data.
4. Describe changes to the ER diagram and/or table implementations. Compare the original and final designs, explain why they differ, and discuss which design is more suitable.
5. Describe functionalities added or removed and explain why.
6. Explain how the advanced database programs complement the application.
7. Have each team member describe one technical challenge in enough detail to help a future team starting a similar project or maintaining this project.
8. Describe any other changes between the final application and the original proposal.
9. Describe future improvements to the application other than interface changes.
10. Describe the final division of labor and reflect on how well the team managed its work.

## 6. Project Video

Submit a video of approximately **15 minutes** showcasing the application. Present it as a pitch to potential users or investors, and do not show code or infrastructure—users and investors are not the intended audience for those details.

## 7. Grading Rubric

| Criterion | Points |
|---|---:|
| Presentation: timeliness and completion within the scheduled time | 1 |
| CRUD operations: reads, insertions, updates, and deletions | 6 |
| Keyword search: interface, code, and query execution | 5 |
| Advanced programs: transactions, triggers, stored procedures, and constraints | 13 |
| Extra credit: GCP hosting and creative component | Up to +3 |
| Final report: completeness and correctness | 3 |
| Final video: approximately 15 minutes and covers the required components | 2 |
| **Total** | **30** |

The advanced-program points are allocated as follows:

| Feature | Points |
|---|---:|
| Transaction(s) | 4 |
| Trigger(s) | 4 |
| Stored procedure(s) | 4 |
| Constraint(s) | 1 |
| **Total** | **13** |

## 8. Submission and Additional Requirements

- Submit the code to the repository.
- Tag the release submitted to Canvas as **`stage.4.2`**. Failure to do so results in a 3% deduction.
- Teams must include a file in the `docs` folder containing the SQL code for their transaction(s), trigger(s), and stored procedure(s).
- All team members must attend the demo. A missing team member receives a zero for the demo.

### Stage 3 revisions

If points were lost on Stage 3, revisions may recover up to 80% of the points lost. To be eligible:

1. Create revised versions of the required Stage 3 documents that address the feedback.
2. Add a file named **`stage3_revisions.md`** explaining which parts of the original submission changed and which comments the changes address.
3. Include the revised documents in the **`stage.4.2`** release.

These revisions must be completed by the Stage 4 Checkpoint 2 deadline. Failure to follow these instructions makes the team ineligible to recover Stage 3 points.

### Penalties

- Missing points or incorrect responses during the demo: **−1% per point**
- No code submitted to the repository by the deadline: **zero for Stage 4**
- Demonstrating code that is not in the repository at the deadline: **zero for Stage 4**
- Making database changes after the deadline: **−5%**
- Using an ORM: **zero for Stage 4**
