using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InteriorDesign.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class FreeformOutline : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_room_windows_wall",
                table: "room_windows");

            migrationBuilder.DropCheckConstraint(
                name: "ck_room_doors_wall",
                table: "room_doors");

            migrationBuilder.AddColumn<string>(
                name: "outline",
                table: "rooms",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_room_windows_wall",
                table: "room_windows",
                sql: "wall IN ('norte', 'sur', 'este', 'oeste') OR wall ~ '^m[1-9][0-9]{0,2}$'");

            migrationBuilder.AddCheckConstraint(
                name: "ck_room_doors_wall",
                table: "room_doors",
                sql: "wall IN ('norte', 'sur', 'este', 'oeste') OR wall ~ '^m[1-9][0-9]{0,2}$'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_room_windows_wall",
                table: "room_windows");

            migrationBuilder.DropCheckConstraint(
                name: "ck_room_doors_wall",
                table: "room_doors");

            migrationBuilder.DropColumn(
                name: "outline",
                table: "rooms");

            migrationBuilder.AddCheckConstraint(
                name: "ck_room_windows_wall",
                table: "room_windows",
                sql: "wall IN ('norte', 'sur', 'este', 'oeste')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_room_doors_wall",
                table: "room_doors",
                sql: "wall IN ('norte', 'sur', 'este', 'oeste')");
        }
    }
}
